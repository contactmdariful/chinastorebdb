import { cn } from '@/lib/utils';

interface AnimatedCheckmarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  sm: 'w-12 h-12',
  md: 'w-20 h-20',
  lg: 'w-28 h-28',
};

const AnimatedCheckmark = ({ size = 'md', className }: AnimatedCheckmarkProps) => {
  return (
    <div className={cn('relative mx-auto', sizeClasses[size], className)}>
      {/* Background circle with pulse animation */}
      <div className="absolute inset-0 rounded-full bg-accent/20 animate-ping" style={{ animationDuration: '1.5s', animationIterationCount: '2' }} />
      
      {/* Main circle */}
      <svg
        className="w-full h-full"
        viewBox="0 0 100 100"
      >
        {/* Circle background */}
        <circle
          cx="50"
          cy="50"
          r="45"
          fill="none"
          stroke="hsl(var(--accent))"
          strokeWidth="4"
          strokeLinecap="round"
          className="animate-[draw-circle_0.6s_ease-out_forwards]"
          style={{
            strokeDasharray: '283',
            strokeDashoffset: '283',
            opacity: 0.3,
          }}
        />
        
        {/* Circle border animation */}
        <circle
          cx="50"
          cy="50"
          r="45"
          fill="hsl(var(--accent) / 0.1)"
          stroke="hsl(var(--accent))"
          strokeWidth="4"
          strokeLinecap="round"
          className="animate-[draw-circle_0.6s_ease-out_forwards]"
          style={{
            strokeDasharray: '283',
            strokeDashoffset: '283',
            transformOrigin: 'center',
            transform: 'rotate(-90deg)',
          }}
        />
        
        {/* Checkmark */}
        <path
          d="M30 52 L45 67 L72 35"
          fill="none"
          stroke="hsl(var(--accent))"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-[draw-check_0.4s_ease-out_0.5s_forwards]"
          style={{
            strokeDasharray: '80',
            strokeDashoffset: '80',
          }}
        />
      </svg>
      
      {/* Inline keyframes */}
      <style>{`
        @keyframes draw-circle {
          to {
            stroke-dashoffset: 0;
          }
        }
        @keyframes draw-check {
          to {
            stroke-dashoffset: 0;
          }
        }
      `}</style>
    </div>
  );
};

export default AnimatedCheckmark;
