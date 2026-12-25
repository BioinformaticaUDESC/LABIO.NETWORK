import {
  requireOptionalNativeModule
} from 'expo-modules-core';

export type LabioMmseqsVersionResult = {
  ok: boolean;
  engine: string;
  version?: string;
  architecture: string;
  device: string;
  binary?: string;
  error?: string;
};

export type LabioMmseqsTaskInput = {
  queryContent: string;
  targetContent: string;
  threads: number;
  searchType?: number;
  sensitivity?: number;
  kmerLength?: number;
  maxSeqs?: number;
  splitMemoryLimit?: string;
  mask?: boolean;
  minUngappedScore?: number;
  formatOutput?: string;
};

export type LabioMmseqsTaskResult = {
  ok: boolean;
  engine: string;
  stdout?: string;
  processOutput?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  searchType?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioMmseqs =
  requireOptionalNativeModule<any>('LabioMmseqs');

export function isLabioMmseqsAvailable():boolean{
  return LabioMmseqs != null;
}

export async function mmseqsVersion():
Promise<LabioMmseqsVersionResult>{
  if(!LabioMmseqs){
    throw new Error(
      'LabioMmseqs native module is not available in this build'
    );
  }

  return await LabioMmseqs.version();
}

export async function runMmseqsEasySearchTask(
  input:LabioMmseqsTaskInput
):Promise<LabioMmseqsTaskResult>{
  if(!LabioMmseqs){
    throw new Error(
      'LabioMmseqs native module is not available in this build'
    );
  }

  return await LabioMmseqs.runEasySearchTask(
    input.queryContent,
    input.targetContent,
    JSON.stringify({
      threads:Math.max(1,Math.floor(input.threads)),
      searchType:input.searchType ?? 3,
      sensitivity:input.sensitivity ?? 1,
      kmerLength:input.kmerLength ?? 8,
      maxSeqs:input.maxSeqs ?? 50,
      splitMemoryLimit:input.splitMemoryLimit ?? '512M',
      mask:input.mask ?? false,
      minUngappedScore:input.minUngappedScore ?? 1,
      formatOutput:input.formatOutput ??
        'query,target,pident,alnlen,mismatch,gapopen,qstart,qend,tstart,tend,evalue,bits'
    })
  );
}

export default LabioMmseqs;
