import { CREATIVE } from './creative.ts';
import type { ToolId } from './tools.ts';

// Fixed creative assignment: only point at tools that can hatch the egg.
export const PREFERRED_HINT_TOOL: ToolId = CREATIVE.hint;
