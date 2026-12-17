import type { Project } from './types';

/** `.tchak` file format version. Bump it (with a migration) on every breaking change. */
export const FORMAT_VERSION = 1;
export const FILE_EXTENSION = 'tchak';

interface TchakFile {
  app: 'tchak';
  format: number;
  project: Project;
}

export function serializeProject(project: Project): string {
  const file: TchakFile = { app: 'tchak', format: FORMAT_VERSION, project };
  return JSON.stringify(file, null, 2);
}

/** Why a file could not be opened. The UI translates it (`fileError.<code>`). */
export type TchakFileErrorCode = 'invalidJson' | 'notTchak' | 'newerFormat' | 'corrupt';

export class TchakFileError extends Error {
  override name = 'TchakFileError';
  constructor(
    readonly code: TchakFileErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Reads a `.tchak` file. Throws `TchakFileError` when the content is not recognized. */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new TchakFileError('invalidJson', 'File is not valid JSON');
  }
  if (!isRecord(data) || data.app !== 'tchak' || typeof data.format !== 'number') {
    throw new TchakFileError('notTchak', 'File is not a Tchak project');
  }
  if (data.format > FORMAT_VERSION) {
    throw new TchakFileError(
      'newerFormat',
      `Project format ${data.format} is newer than supported format ${FORMAT_VERSION}`,
    );
  }
  const project = data.project;
  if (
    !isRecord(project) ||
    !Array.isArray(project.kit) ||
    !Array.isArray(project.patterns) ||
    !Array.isArray(project.song) ||
    typeof project.tempo !== 'number'
  ) {
    throw new TchakFileError('corrupt', 'Project is incomplete or corrupt');
  }
  return project as unknown as Project;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
