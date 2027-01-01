const home = '/var/www/yanocare';

/** Runs as its own user, so it cannot read other projects on the server. */
const shared = { uid: 'yanocare', gid: 'yanocare', time: true };

module.exports = {
  apps: [
    {
      ...shared,
      name: 'yanocare-api',
      cwd: `${home}/api`,
      script: 'dist/main.js',
      node_args: `--env-file=${home}/api.env`,
      max_memory_restart: '600M',
    },
    {
      ...shared,
      name: 'yanocare-web',
      cwd: `${home}/web`,
      script: 'node_modules/next/dist/bin/next',
      // The name, not 127.0.0.1: Next calls itself "localhost", and with any other
      // value the Arabic rewrite counts as another site and answers 500 over https.
      args: 'start -p 3100 -H localhost',
      // nginx connects to 127.0.0.1, so "localhost" must not become ::1.
      node_args: '--dns-result-order=ipv4first',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '700M',
    },
  ],
};
