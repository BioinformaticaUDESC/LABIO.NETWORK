import {
  requireOptionalNativeModule
} from 'expo-modules-core';

export type LabioFastpVersionResult = {
  ok: boolean;
  engine: string;
  architecture: string;
  device: string;
  message: string;
};

export type LabioFastpTaskInput = {
  input1: string;
  input2?: string;
  output1: string;
  output2?: string;
  json: string;
  html?: string;
  threads?: number;
};

export type LabioFastpTaskResult = {
  ok: boolean;
  engine: string;
  paired?: boolean;
  threads?: number;
  input1?: string;
  input2?: string;
  output1?: string;
  output2?: string;
  json?: string;
  html?: string;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioFastp =
  requireOptionalNativeModule<any>('LabioFastp');

export function isLabioFastpAvailable(): boolean {
  return LabioFastp != null;
}

export async function fastpVersion():
Promise<LabioFastpVersionResult> {

  if (!LabioFastp) {
    throw new Error(
      'LabioFastp native module is not available in this build'
    );
  }

  return await LabioFastp.version();
}

export async function runFastpTask(
  input: LabioFastpTaskInput
): Promise<LabioFastpTaskResult> {

  if (!LabioFastp) {
    throw new Error(
      'LabioFastp native module is not available in this build'
    );
  }

  return await LabioFastp.runFastpTask(
    input.input1,
    input.input2 ?? null,
    input.output1,
    input.output2 ?? null,
    input.json,
    input.html ?? null,
    Math.max(
      1,
      Math.min(
        8,
        input.threads ?? 2
      )
    )
  );
}

export default LabioFastp;
