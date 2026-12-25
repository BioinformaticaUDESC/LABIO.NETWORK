import {
  requireOptionalNativeModule
} from 'expo-modules-core';

export type LabioFreeSasaVersionResult = {
  ok: boolean;
  engine: string;
  version?: string;
  architecture: string;
  device: string;
  binary?: string;
  error?: string;
};

export type LabioFreeSasaTaskInput = {
  pdbContent: string;
  threads: number;
  algorithm?: 'lee-richards'|'shrake-rupley';
  probeRadius?: number;
  resolution?: number;
  radii?: 'protor'|'naccess';
  includeHetatm?: boolean;
  includeHydrogen?: boolean;
};

export type LabioFreeSasaTaskResult = {
  ok: boolean;
  engine: string;
  version?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  algorithm?: string;
  probeRadius?: number;
  resolution?: number;
  totalArea?: number;
  apolarArea?: number;
  polarArea?: number;
  atomCount?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioFreeSasa =
  requireOptionalNativeModule<any>('LabioFreeSasa');

export function isLabioFreeSasaAvailable():boolean{
  return LabioFreeSasa != null;
}

export async function freeSasaVersion():
Promise<LabioFreeSasaVersionResult>{
  if(!LabioFreeSasa){
    throw new Error(
      'LabioFreeSasa native module is not available in this build'
    );
  }

  return await LabioFreeSasa.version();
}

export async function runFreeSasaTask(
  input:LabioFreeSasaTaskInput
):Promise<LabioFreeSasaTaskResult>{
  if(!LabioFreeSasa){
    throw new Error(
      'LabioFreeSasa native module is not available in this build'
    );
  }

  return await LabioFreeSasa.runTask(
    input.pdbContent,
    JSON.stringify({
      threads:Math.max(1,Math.floor(input.threads)),
      algorithm:input.algorithm ?? 'lee-richards',
      probeRadius:input.probeRadius ?? 1.4,
      resolution:input.resolution ??
        (input.algorithm === 'shrake-rupley' ? 100 : 20),
      radii:input.radii ?? 'protor',
      includeHetatm:input.includeHetatm ?? false,
      includeHydrogen:input.includeHydrogen ?? false
    })
  );
}

export default LabioFreeSasa;
