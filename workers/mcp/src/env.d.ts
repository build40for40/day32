// The secrets, which `wrangler types` can't see. Either can be unset at runtime and read as undefined, so every use checks.
interface __BaseEnv_Env {
  ANTHROPIC_API_KEY: string;
  WORKOS_API_KEY: string;
}
