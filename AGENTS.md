# Repository Instructions

## Project context
- Read `CODEX_CONTEXT.md` before starting each task and treat it as the primary project reference.
- Inspect other files only when they are directly relevant to the requested change. Do not repeat architecture discovery.

## Efficient implementation
- Avoid full-repository exploration for routine tasks and do not reread unrelated files.
- Keep investigation concise; implement directly without routine narration.
- Prefer focused changes. Avoid rewrites, unrelated refactoring, and repeating completed work.
- Modify only files needed for the requested task. Keep final reports concise.

## Quality and safety
- Token efficiency must never reduce code quality, correctness, security, or accessibility.
- Preserve existing architecture and functionality, Supabase contracts and security, Arabic RTL, and accessibility behavior.
- Do not weaken validation, authorization, RLS, or error handling.
- Do not add packages without a clear need and approval. Never expose secrets or service-role keys.
- Do not modify migrations or database contracts unless explicitly requested.

## Testing
- Start with the most relevant targeted tests; run build when code changes warrant it and expand testing based on risk and scope.
- Report only checks actually executed and their results. Never claim an unrun test passed.

## Task boundaries
- Do not make unrelated changes or commit unless explicitly instructed.
