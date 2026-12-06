import outputs from "@/amplify_outputs.json";

// The parts of the sandbox-generated amplify_outputs.json the UI reads directly.
// Both are optional: they are missing until `npx ampx sandbox` has deployed.
type AmplifyOutputs = {
  custom?: { apiUrl?: string };
  storage?: { bucket_name?: string };
};

const typed = outputs as AmplifyOutputs;

export const apiUrl = typed.custom?.apiUrl;
export const storageBucket = typed.storage?.bucket_name;
