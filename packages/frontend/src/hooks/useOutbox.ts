import { useEffect } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { mergeRows, sameMessage, type Row } from './messageMerge'

export function acceptMessage(client: QueryClient, key: string[], message: Row) {
  client.setQueryData<Row[]>(key, old =>
    mergeRows(old ?? [], [message], key[0] === 'direct-messages' ? 200 : 50))
}

export function useOutbox(kind: string, id: string, userId: string, history: Row[] | undefined,
  post: (id: string, content: string, clientId: string) => Promise<unknown>) {
  const client = useQueryClient()
  const key = [kind, id]
  const queue = ['outbox', kind, id, userId]
  const { data: drafts = [] } = useQuery<Row[]>({
    queryKey: queue, initialData: [], enabled: false, gcTime: Infinity,
  })
  const saved = Array.isArray(history) ? history : []
  const remaining = drafts.filter(d => !saved.some(m => sameMessage(m, d)))
  useEffect(() => {
    if (remaining.length !== drafts.length) {
      client.setQueryData<Row[]>(queue, old => old?.filter(d => !saved.some(m => sameMessage(m, d))))
    }
  }, [drafts, history, kind, id, userId, client])

  async function send(content: string, token: string = crypto.randomUUID()) {
    const draft: Row = { _id: token, content, clientMessageId: token, senderId: userId,
      createdAt: new Date().toISOString(), state: 'pending' }
    client.setQueryData<Row[]>(queue, (old = []) =>
      [...old.filter(d => d._id !== token), draft])
    try {
      const msg = await post(id, content, token) as Row
      if (!msg?._id) throw new Error('Missing saved message')
      if (!client.getQueryData<Row[]>(queue)?.some(d => d._id === token)) return
      acceptMessage(client, key, msg)
      client.setQueryData<Row[]>(queue, old => old?.filter(d => d._id !== token))
      void client.invalidateQueries({ queryKey: [kind === 'direct-messages' ? 'direct-chats' : 'class-groups'] })
    } catch (err) {
      const errorText = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message || 'Failed to send'

      client.setQueryData<Row[]>(queue, old => old?.map(d =>
        d._id === token ? { ...d, errorText, state: 'failed' as const } : d))
    }
  }
  return { msgList: [...saved, ...remaining], send }
}
