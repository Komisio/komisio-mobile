import { fetch } from "expo/fetch";
import { supabase } from "./supabase";
import { mobileEndpoint } from "./mobile-command-http";
import { executeTool, type ToolsCommand } from "./store-tools";

const endpoint =
  mobileEndpoint(process.env.EXPO_PUBLIC_KOMISIO_WEB_URL)?.replace(
    /seller$/,
    "store-tools",
  ) ?? null;
export async function tool<T extends ToolsCommand>(
  owner: string,
  command: T,
  signal: AbortSignal,
) {
  const request = new AbortController();
  const cancel = () => request.abort();
  if (signal.aborted) throw Error();
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, 57000);
  try {
    return await executeTool(command, owner, request.signal, {
      endpoint,
      send: fetch,
      session: async () => {
        const { data, error } = await supabase.auth.getSession();
        return !error && data.session
          ? { user: data.session.user.id, token: data.session.access_token }
          : null;
      },
    });
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
