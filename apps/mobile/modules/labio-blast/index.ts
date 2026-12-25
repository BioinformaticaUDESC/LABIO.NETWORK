import {
  requireOptionalNativeModule
} from 'expo-modules-core';

export type LabioBlastVersionResult = {
  ok: boolean;
  engine: string;
  version?: string;
  architecture: string;
  device: string;
  binary?: string;
  error?: string;
};

export type LabioBlastTaskInput = {
  program?: 'blastn'|'blastp'|'blastx'|'tblastn'|'tblastx'|'psiblast'|'rpsblast'|'rpstblastn';
  queryContent: string;
  database?: string;
  task?: string;
  outfmt?: string;
  evalue?: number;
  threads?: number;
};

export type LabioBlastTaskResult = {
  ok: boolean;
  engine: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  database?: string;
  task?: string;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioBlast =
  requireOptionalNativeModule<any>('LabioBlast');

export function isLabioBlastAvailable(): boolean {
  return LabioBlast != null;
}

export async function blastVersion():
Promise<LabioBlastVersionResult> {

  if (!LabioBlast) {
    throw new Error(
      'LabioBlast native module is not available in this build'
    );
  }

  return await LabioBlast.version();
}

export async function runBlastnTask(
  input: LabioBlastTaskInput
): Promise<LabioBlastTaskResult> {

  if (!LabioBlast) {
    throw new Error(
      'LabioBlast native module is not available in this build'
    );
  }

  const threads = Math.max(
    1,
    Math.min(
      8,
      Math.floor(input.threads ?? 2)
    )
  );

  return await LabioBlast.runBlastnTask(
    input.queryContent,
    input.database ?? 'tinydb',
    input.task ?? 'blastn-short',
    input.outfmt ??
      '6 qseqid sseqid pident length mismatch gapopen qstart qend sstart send evalue bitscore',
    input.evalue ?? 1000,
    threads
  );
}

export async function runBlastTask(
  input: LabioBlastTaskInput
): Promise<LabioBlastTaskResult> {
  if (!LabioBlast) {
    throw new Error('LabioBlast native module is not available in this build');
  }
  const threads=Math.max(1,Math.floor(input.threads ?? 1));
  return await LabioBlast.runBlastTask(
    input.program ?? 'blastn',
    input.queryContent,
    input.database ?? 'tinydb',
    input.task ?? '',
    input.outfmt ??
      '6 qseqid sseqid pident length mismatch gapopen qstart qend sstart send evalue bitscore',
    input.evalue ?? 10,
    threads
  );
}

export default LabioBlast;
