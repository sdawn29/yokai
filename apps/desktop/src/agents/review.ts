/** What a review by one of the person's agents is asked for and answers. */
export interface ReviewFinding {
  level: 'high' | 'medium' | 'low';
  file: string;
  line?: number;
  title: string;
  comment: string;
}

/** An agent that can review. */
export interface ReviewAgent {
  id: string;
  label: string;
  /** The models it offers, when Yokai knows them. */
  models?: { id: string; label: string }[];
  /** The one the person chose for it, or its own default. */
  model?: string;
}

export interface ReviewInput {
  folder: string;
  /** A commit the folder's repository already holds. */
  commit: string;
  agent: string;
  /** One of the agent's `models`. Left out, it is the agent's `model`. */
  model?: string;
  /** What the change is: its title, description and diff. */
  instructions: string;
  /** Paths the change touches, for a model that cannot read the files itself. */
  changed: string[];
}

export interface ReviewResult {
  findings: ReviewFinding[];
  /** False when the model saw only the instructions and the changed files. */
  readCheckout: boolean;
}
