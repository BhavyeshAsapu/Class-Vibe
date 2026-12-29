export type Row = {
  _id: string
  senderId: string | { _id?: string; id?: string }
  createdAt: string
  content: string
  clientMessageId?: string
  deliveredAt?: string
  readBy?: string[]
  errorText?: string
  isRead?: boolean
  state?: 'pending' | 'failed'
}

export function sender(row: Row) {
  return typeof row.senderId === 'string' ? row.senderId : row.senderId?._id ?? row.senderId?.id
}

export function sameMessage(a: Row, b: Row) {
  return a._id === b._id || Boolean(a.clientMessageId &&
    a.clientMessageId === b.clientMessageId && sender(a) === sender(b))
}

// HTTP, socket echoes and history can arrive in any order.
export function mergeRows(old: Row[], incoming: Row[], limit: number) {
  const rows = [...old]
  for (const item of incoming) {
    const i = rows.findIndex(r => sameMessage(r, item))
    if (i < 0) rows.push(item)
    else rows[i] = { ...item, deliveredAt: item.deliveredAt || rows[i].deliveredAt,
      readBy: [...new Set([...(item.readBy ?? []), ...(rows[i].readBy ?? [])])],
      isRead: item.isRead || rows[i].isRead }
  }
  return rows.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(-limit)
}
