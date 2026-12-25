import {
  requireOptionalNativeModule
} from 'expo-modules-core';

export type LabioDockingNativeTestResult = {
  ok: boolean;
  engine: string;
  architecture: string;
  device: string;
  iterations: number;
  elapsed_ms: number;
  result: number;
};

export type LabioDockingCppTestResult = {
  ok: boolean;
  engine: string;
  architecture: string;
  device: string;
  message: string;
};


export type LabioDockingRealTestResult = {
  ok: boolean;
  engine: string;
  architecture: string;
  device: string;
  elapsed_ms: number;
  receptor_path: string;
  ligand_path: string;
  message: string;
};

const LabioDocking =
  requireOptionalNativeModule<any>('LabioDocking');

export function isLabioDockingAvailable(): boolean {
  return LabioDocking != null;
}

export async function nativeDockingTest():
Promise<LabioDockingNativeTestResult> {

  if(!LabioDocking){
    throw new Error(
      'LabioDocking native module is not available in this build'
    );
  }

  return await LabioDocking.nativeTest();
}

export async function cppDockingTest():
Promise<LabioDockingCppTestResult> {

  if(!LabioDocking){
    throw new Error(
      'LabioDocking native module is not available in this build'
    );
  }

  return await LabioDocking.cppTest();
}


export async function realDockingTest(
  cpuThreads:number,
  exhaustiveness=1,
  numModes=3,
  maxEvals=0
):Promise<LabioDockingRealTestResult> {

  if(!LabioDocking){
    throw new Error(
      'LabioDocking native module is not available in this build'
    );
  }

  const cpu=Math.max(
    1,
    Math.floor(Number(cpuThreads) || 1)
  );

  const effort=Math.max(1,Math.min(32,Math.floor(Number(exhaustiveness) || 1)));
  const modes=Math.max(1,Math.min(20,Math.floor(Number(numModes) || 3)));
  const evaluations=Math.max(0,Math.min(100000000,Math.floor(Number(maxEvals) || 0)));

  return await LabioDocking.dockingTest(cpu,effort,modes,evaluations);
}

export default LabioDocking;
