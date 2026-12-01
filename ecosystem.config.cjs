module.exports = {
  apps: [
    {
      name: "datazen-api",
      script: "apps/api/dist/server.js",
      node_args: "--max-http-header-size=2097152",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
