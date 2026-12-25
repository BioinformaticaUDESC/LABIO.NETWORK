import { requireOptionalNativeModule } from 'expo-modules-core';

export type FeatureCountsTaskInput = {
  alignmentContent: string;
  annotationContent: string;
  threads: number;
  pairedEnd?: boolean;
  featureType?: string;
  attributeType?: string;
};

export type FeatureCountsTaskResult = {
  ok: boolean;
  engine: string;
  version: string;
  stdout?: string;
  summary?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioFeatureCounts = requireOptionalNativeModule<any>('LabioFeatureCounts');

export function isLabioFeatureCountsAvailable(): boolean {
  return LabioFeatureCounts != null;
}

export async function runFeatureCountsTask(input: FeatureCountsTaskInput): Promise<FeatureCountsTaskResult> {
  if (!LabioFeatureCounts) throw new Error('LabioFeatureCounts native module is not available');
  return await LabioFeatureCounts.runTask(
    input.alignmentContent,
    input.annotationContent,
    Math.max(1, Math.floor(input.threads)),
    Boolean(input.pairedEnd),
    input.featureType ?? 'exon',
    input.attributeType ?? 'gene_id'
  );
}

export default LabioFeatureCounts;
