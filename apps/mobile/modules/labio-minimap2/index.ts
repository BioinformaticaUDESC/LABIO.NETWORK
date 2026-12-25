import { requireOptionalNativeModule } from 'expo-modules-core';

export type Minimap2Preset =
  | 'map-ont'
  | 'map-hifi'
  | 'map-pb'
  | 'sr'
  | 'splice'
  | 'splice:hq'
  | 'asm5'
  | 'asm10'
  | 'asm20';

export type LabioMinimap2TaskInput = {
  referenceContent: string;
  queryContent: string;
  preset: Minimap2Preset;
  outputFormat: 'paf' | 'sam';
  threads: number;
};

export type LabioMinimap2TaskResult = {
  ok: boolean;
  engine: string;
  version: string;
  preset?: string;
  outputFormat?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioMinimap2 =
  requireOptionalNativeModule<any>('LabioMinimap2');

export function isLabioMinimap2Available(): boolean {
  return LabioMinimap2 != null;
}

export async function minimap2Version(): Promise<LabioMinimap2TaskResult> {
  if (!LabioMinimap2) {
    throw new Error('LabioMinimap2 native module is not available in this build');
  }
  return await LabioMinimap2.version();
}

export async function runMinimap2Task(
  input: LabioMinimap2TaskInput
): Promise<LabioMinimap2TaskResult> {
  if (!LabioMinimap2) {
    throw new Error('LabioMinimap2 native module is not available in this build');
  }

  return await LabioMinimap2.runTask(
    input.referenceContent,
    input.queryContent,
    input.preset,
    input.outputFormat,
    Math.max(1, Math.floor(input.threads))
  );
}

export default LabioMinimap2;
