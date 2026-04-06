// PM2 Cluster Mode Configuration
// For production with 20k+ users, use all CPU cores
//
// Usage:
//   pm2 start ecosystem.config.js
//   pm2 list                  # View running processes
//   pm2 logs                   # View logs
//   pm2 restart all           # Restart all instances
//   pm2 scale gamaos-api +2    # Scale up instances
//   pm2 delete all            # Stop all processes

module.exports = {
  apps: [{
    name: 'gamaos-api',
    script: 'dist/server.js',
    instances: 'max',           // Use all available CPU cores
    exec_mode: 'cluster',        // Cluster mode (not fork)
    max_memory_restart: '1G',    // Restart if memory exceeds 1GB
    env: {
      NODE_ENV: 'production'
    },
    error_file: 'logs/err.log',
    out_file: 'logs/out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    merge_logs: true,
    autorestart: true,
    max_restarts: 10,
    min_uptime: '10s'
  }]
};
