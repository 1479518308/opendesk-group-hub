import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function startWebWatch(options: {
  opendeskPath: string;
  configDir: string;
  workspace: string;
  workerPath: string;
}): Promise<{ url: string; close: () => Promise<void> }> {
  const web = await import(
    pathToFileURL(path.join(options.opendeskPath, 'src/main/web-main.ts')).href,
  );
  const handle = await web.startWebApplication({
    hostname: '127.0.0.1',
    port: 0,
    workspace: options.workspace,
    configDirectory: options.configDir,
    initRuntime: true,
    getWorkerPath: () => options.workerPath,
  });
  return {
    url: handle.server.url.href,
    close: () => handle.stop(),
  };
}
