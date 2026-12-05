import { Button as SharedButton, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';
export function Button({ className, ...props }: ButtonProps) {
 return <SharedButton variant="ghost" {...props} className={cn('h-auto p-0 rounded-none bg-transparent shadow-none hover:bg-transparent gap-0 font-normal text-inherit', className)} />;
}
