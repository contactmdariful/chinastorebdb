import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { BD_DISTRICTS } from '@/lib/bdDistricts';
import { cn } from '@/lib/utils';

/** Optional, searchable district list (Bengali or English). Choosing one also sets inside/outside Dhaka for the delivery charge. */
export default function DistrictPicker({ value, onChange, disabled }: { value: string | null; onChange: (bn: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">জেলা</p>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled} data-testid="district-picker"
            className="h-11 w-full justify-between text-base font-normal">
            <span className={cn(!value && 'text-muted-foreground')}>{value || 'জেলা খুঁজুন বা বেছে নিন'}</span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput placeholder="জেলার নাম লিখুন…" />
            <CommandList className="max-h-60">
              <CommandEmpty>কোনো জেলা পাওয়া যায়নি</CommandEmpty>
              {BD_DISTRICTS.map((d) => (
                <CommandItem key={d.en} value={`${d.bn} ${d.en}`} onSelect={() => { onChange(d.bn); setOpen(false); }}>
                  <Check className={cn('mr-2 h-4 w-4', value === d.bn ? 'opacity-100' : 'opacity-0')} aria-hidden />
                  {d.bn} <span className="ml-2 text-xs text-muted-foreground">{d.en}</span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
