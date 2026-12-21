import { ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ElementType;
  description?: string;
  trend?: {
    value: number;
    label?: string;
  };
  isLoading?: boolean;
  variant?: 'default' | 'success' | 'warning' | 'danger';
}

const variantStyles = {
  default: 'bg-card',
  success: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900',
  warning: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900',
  danger: 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900',
};

const iconVariantStyles = {
  default: 'bg-muted text-muted-foreground',
  success: 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400',
  warning: 'bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400',
  danger: 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400',
};

const StatCard = ({
  title,
  value,
  icon: Icon,
  description,
  trend,
  isLoading,
  variant = 'default',
}: StatCardProps) => {
  const TrendIcon = trend 
    ? trend.value > 0 
      ? TrendingUp 
      : trend.value < 0 
        ? TrendingDown 
        : Minus
    : null;

  const trendColor = trend
    ? trend.value > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : trend.value < 0
        ? 'text-red-600 dark:text-red-400'
        : 'text-muted-foreground'
    : '';

  return (
    <Card className={cn('transition-all hover:shadow-md', variantStyles[variant])}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1 sm:pb-2 px-3 sm:px-6 pt-3 sm:pt-6">
        <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground truncate pr-2">
          {title}
        </CardTitle>
        <div className={cn('p-1.5 sm:p-2 rounded-lg shrink-0', iconVariantStyles[variant])}>
          <Icon className="h-3 w-3 sm:h-4 sm:w-4" />
        </div>
      </CardHeader>
      <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
        {isLoading ? (
          <Skeleton className="h-6 sm:h-8 w-16 sm:w-24" />
        ) : (
          <div className="text-lg sm:text-2xl font-bold tracking-tight">{value}</div>
        )}
        
        <div className="flex items-center justify-between mt-1 sm:mt-2">
          {description && (
            <p className="text-[10px] sm:text-xs text-muted-foreground truncate pr-2">{description}</p>
          )}
          
          {trend && TrendIcon && (
            <div className={cn('flex items-center gap-0.5 sm:gap-1 text-[10px] sm:text-xs font-medium shrink-0', trendColor)}>
              <TrendIcon className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
              <span>{Math.abs(trend.value)}%</span>
              {trend.label && (
                <span className="text-muted-foreground font-normal hidden sm:inline">{trend.label}</span>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default StatCard;
