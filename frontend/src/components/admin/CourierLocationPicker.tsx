import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Input } from '@/components/ui/input';
import { fetchCourierLocations, isLocationRequired, type CourierProvider, type LocationLevel } from '@/lib/couriers';

interface Props {
  provider: CourierProvider;
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
}

/** What a level needs from the levels above it before the courier can list it. */
const NEEDS: Record<string, string> = { zone_id: 'city_id', area_id: 'zone_id', thana: 'city', postcode: 'thana', area: 'postcode' };

const Level = ({ provider, level, value, onChange }: Props & { level: LocationLevel }) => {
  const [search, setSearch] = useState('');
  const name = level.key.replace(/_id$/, '');
  const apiLevel = level.key === 'package_code' ? level.key : name;
  // RedX has one flat area list; the others are a chain.
  const parent = provider.code === 'redx' ? undefined : NEEDS[level.key];
  const enabled = !parent || !!value[parent];
  const chosen: Record<string, string> = Object.fromEntries(provider.locations.map((l): [string, string] => [l.key, value[l.key] ?? '']).filter(([, v]) => v));
  const parents: Record<string, string> = Object.fromEntries(Object.entries(chosen).filter(([k]) => k !== level.key));

  const { data, isLoading, error } = useQuery({
    queryKey: ['courier-areas', provider.code, level.key, parent ? value[parent] : null, value.city_id, value.city],
    queryFn: () => fetchCourierLocations(provider.code, apiLevel, parents),
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

  const all = data ?? [];
  const shown = search ? all.filter((o) => o.name.toLowerCase().includes(search.toLowerCase())) : all;

  const pick = (id: string) => {
    // Choosing a level clears the levels below it.
    const at = provider.locations.findIndex((l) => l.key === level.key);
    const next: Record<string, string> = {};
    provider.locations.forEach((l, i) => {
      if (value[l.key] && (i < at || l.key === 'package_code')) next[l.key] = value[l.key];
    });
    if (id) next[level.key] = id;
    if (level.key === 'area_id') next.area_name = all.find((o) => o.id === id)?.name ?? '';
    onChange(next);
  };

  return (
    <div className="space-y-1">
      <label className="text-sm font-medium">
        {level.label}
        {isLocationRequired(level, value) ? ' *' : ' (ঐচ্ছিক)'}
      </label>
      {all.length > 15 && (
        <Input placeholder={`${level.label} খুঁজুন`} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9" />
      )}
      <select
        aria-label={level.label}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
        value={value[level.key] ?? ''}
        disabled={!enabled || isLoading}
        onChange={(e) => pick(e.target.value)}
      >
        <option value="">{isLoading && enabled ? 'লোড হচ্ছে…' : 'বাছাই করুন'}</option>
        {shown.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-destructive">{(error as Error).message}</p>}
    </div>
  );
};

const CourierLocationPicker = (props: Props) => (
  <div className="space-y-3">
    {props.provider.locations.map((level) => (
      <Level key={`${props.provider.code}-${level.key}`} level={level} {...props} />
    ))}
  </div>
);

export default CourierLocationPicker;
