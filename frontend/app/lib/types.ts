/** Response shapes returned by the FastAPI inference service. */

export type Defect = {
  index: number;
  class: string;
  label: string;
  defectId: string;
  confidence: number;
  bbox: [number, number, number, number];
  probabilities: Record<string, number>;
  cnnAgrees: boolean;
  zoomUrl: string;
  gradcamUrl: string;
};

export type GroundTruth = { class: string; label: string; bbox: [number, number, number, number] };

export type PredictResponse = {
  status: "defects_found" | "no_defects";
  /** template: compared with a reference image; selfref: single board image; patch: a cropped defect. */
  mode: "template" | "selfref" | "patch";
  defectCount: number;
  defects: Defect[];
  bboxUrl: string;
  label: string;
  defectId: string | null;
  confidence: number | null;
  timingMs: { localize: number; classify: number };
  model: { version: string; type: string };
  groundTruth?: GroundTruth[];
  /** Caveat about this result, e.g. that the image does not look like the boards the model was trained on. */
  notice?: string | null;
};

export type SampleInfo = { id: string; board: string; groundTruth: GroundTruth[] };
