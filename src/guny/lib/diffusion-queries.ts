import { queryOptions } from "@tanstack/react-query";
import { getDiffusion, getWorkflow } from "./diffusion.functions";
export const diffusionQuery = queryOptions({ queryKey: ["diffusion"], queryFn: () => getDiffusion() });
export const workflowQuery = (id: string) => queryOptions({ queryKey: ["diffusion-workflow", id], queryFn: () => getWorkflow({ data: { id } }) });