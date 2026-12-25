import { requireOptionalNativeModule } from 'expo-modules-core';

export type HyphyTaskInput = {
  analysis?: string;
  alignmentBase64?: string;
  tree?: string;
  scriptBase64?: string;
  threads: number;
};

const LabioHyphy = requireOptionalNativeModule<any>('LabioHyphy');

export function isLabioHyphyAvailable():boolean {
  return LabioHyphy != null;
}

export async function hyphyVersion() {
  if(!LabioHyphy) throw new Error('LabioHyphy native module is not available');
  return await LabioHyphy.version();
}

export async function runHyphyTask(input:HyphyTaskInput) {
  if(!LabioHyphy) throw new Error('LabioHyphy native module is not available');
  return await LabioHyphy.runTask(
    input.analysis || '',
    input.alignmentBase64 || '',
    input.tree || '',
    input.scriptBase64 || '',
    Math.max(1, Number(input.threads || 1))
  );
}

export default LabioHyphy;
