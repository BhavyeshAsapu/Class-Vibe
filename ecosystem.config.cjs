module.exports = {
  apps: [
    {
      name: 'classvibe-backend',
      cwd: '/Users/bhavyesh/Projects /ClassVibe/packages/backend',
      script: 'src/index.ts',
      interpreter: 'npx',
      interpreter_args: 'tsx',
      watch: false,
      autorestart: true,
      max_restarts: 5,
      env: { NODE_ENV: 'development' },
    },
    {
      name: 'classvibe-frontend',
      cwd: '/Users/bhavyesh/Projects /ClassVibe/packages/frontend',
      script: 'npm',
      args: 'run dev',
      watch: false,
      autorestart: true,
      max_restarts: 5,
    },
  ],
}
