import {
  requireOptionalNativeModule
} from 'expo-modules-core';

export type LabioMafftVersionResult = {
  ok: boolean;
  engine: string;
  version?: string;
  strategy?: string;
  architecture: string;
  device: string;
  binary?: string;
  error?: string;
};

export type LabioMafftTaskInput = {
  inputContent: string;
  threads: number;
};

export type LabioMafftTaskResult = {
  ok: boolean;
  engine: string;
  version?: string;
  strategy?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  sequenceCount?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioMafft =
  requireOptionalNativeModule<any>('LabioMafft');

export function isLabioMafftAvailable():boolean{
  return LabioMafft != null;
}

export async function mafftVersion():
Promise<LabioMafftVersionResult>{
  if(!LabioMafft){
    throw new Error(
      'LabioMafft native module is not available in this build'
    );
  }

  return await LabioMafft.version();
}

export async function runMafftTask(
  input:LabioMafftTaskInput
):Promise<LabioMafftTaskResult>{
  if(!LabioMafft){
    throw new Error(
      'LabioMafft native module is not available in this build'
    );
  }

  return await LabioMafft.runTask(
    input.inputContent,
    JSON.stringify({
      threads:Math.max(1,Math.floor(input.threads))
    })
  );
}

export default LabioMafft;
