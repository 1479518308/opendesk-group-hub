import fs from 'node:fs';
import path from 'node:path';
import { agentOfficeRoot } from './clone.js';

function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

export function listFlows(configDir: string): any[] {
  const root = path.join(agentOfficeRoot(path.resolve(configDir)), 'flows');
  if (!fs.existsSync(root)) return [];

  const staffRoot = path.join(agentOfficeRoot(path.resolve(configDir)), 'staffs');
  return fs
    .readdirSync(root)
    .filter((id) => fs.existsSync(path.join(root, id, 'flow.json')))
    .map((id) => {
      const flow = readJson(path.join(root, id, 'flow.json')) ?? {};
      const members = (flow.memberIds ?? []).map((staffId: string) => {
        const staff = readJson(path.join(staffRoot, staffId, 'staff.json')) ?? {};
        return {
          id: staffId,
          name: staff.name ?? staffId,
          title: staff.title,
        };
      });
      return {
        id: flow.id ?? id,
        name: flow.name,
        status: flow.status,
        projectTeam: flow.projectTeam,
        members,
      };
    });
}
