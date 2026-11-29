export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};

export type AiDeductionEvaluateApiResponse =
  | {
      readonly configured: false;
      readonly reason: string;
    }
  | {
      readonly configured: true;
      readonly provider: string;
      readonly result: {
        readonly candidateAnomalyId: string | null;
        readonly candidateDeductionId: string | null;
        readonly semanticStatus:
          | 'matched'
          | 'partially_matched'
          | 'contradicted'
          | 'too_vague'
          | 'no_supported_match';
        readonly contradiction: boolean;
        readonly confidence: number;
        readonly briefExplanation: string;
      };
    };
