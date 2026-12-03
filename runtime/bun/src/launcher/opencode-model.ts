import { LauncherError } from "./types";

type Model = { providerID: string; id: string; variant?: string };

export const unavailable = (detail: string): never => {
  throw new LauncherError(detail, "opencode_model_unavailable", "choose a model and variant available in OpenCode, then retry", detail);
};

export function parseOpenCodeModel(requested: string, effort?: string | null): Model {
  let variant = effort || undefined;
  const hash = requested.indexOf("#"), ref = hash < 0 ? requested : requested.slice(0, hash);
  const inline = hash < 0 ? undefined : requested.slice(hash + 1);
  if (hash >= 0 && (!inline || inline.includes("#"))) unavailable(`invalid OpenCode model variant in '${requested}'`);
  if (inline && variant && inline !== variant) unavailable(`OpenCode model variant '${inline}' conflicts with the requested variant '${variant}'`);
  variant ??= inline;
  const slash = ref.indexOf("/");
  if (slash <= 0 || slash === ref.length - 1) unavailable(`OpenCode model '${requested}' must be provider/model, optionally followed by #variant`);
  return { providerID: ref.slice(0, slash), id: ref.slice(slash + 1), ...(variant ? { variant } : {}) };
}
