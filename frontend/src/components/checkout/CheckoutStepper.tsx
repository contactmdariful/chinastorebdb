import { Check, Loader2, User, Truck, CreditCard, CheckCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';

export type CheckoutStep = 'info' | 'shipping' | 'payment' | 'confirm';

interface Step {
  id: CheckoutStep;
  label: string;
  icon: React.ElementType;
}

const steps: Step[] = [
  { id: 'info', label: 'তথ্য', icon: User },
  { id: 'shipping', label: 'ডেলিভারি', icon: Truck },
  { id: 'payment', label: 'পেমেন্ট', icon: CreditCard },
  { id: 'confirm', label: 'নিশ্চিত', icon: CheckCircle },
];

interface CheckoutStepperProps {
  currentStep: CheckoutStep;
  isLoading?: boolean;
  completedSteps?: CheckoutStep[];
}

const CheckoutStepper = ({ currentStep, isLoading, completedSteps = [] }: CheckoutStepperProps) => {
  const isMobile = useIsMobile();
  
  const currentStepIndex = steps.findIndex(s => s.id === currentStep);

  return (
    <div className="w-full mb-6 md:mb-8">
      <div className="flex items-center justify-between">
        {steps.map((step, index) => {
          const isCompleted = completedSteps.includes(step.id);
          const isCurrent = step.id === currentStep;
          const isPast = index < currentStepIndex;
          const isActive = isCurrent || isPast || isCompleted;
          const StepIcon = step.icon;
          
          return (
            <div key={step.id} className="flex-1 flex items-center">
              {/* Step circle */}
              <div className="flex flex-col items-center w-full">
                <div
                  className={cn(
                    "rounded-full flex items-center justify-center border-2 transition-all duration-300",
                    // Smaller size on mobile
                    isMobile ? "w-9 h-9" : "w-10 h-10",
                    isCompleted
                      ? "bg-secondary border-secondary text-secondary-foreground"
                      : isCurrent
                        ? "bg-primary border-primary text-primary-foreground"
                        : isActive
                          ? "bg-primary/20 border-primary text-primary"
                          : "bg-muted border-muted-foreground/30 text-muted-foreground"
                  )}
                >
                  {isCompleted ? (
                    <Check className={cn(isMobile ? "h-4 w-4" : "h-5 w-5")} />
                  ) : isCurrent && isLoading ? (
                    <Loader2 className={cn("animate-spin", isMobile ? "h-4 w-4" : "h-5 w-5")} />
                  ) : isMobile ? (
                    // Show icon on mobile
                    <StepIcon className="h-4 w-4" />
                  ) : (
                    // Show number on desktop
                    <span className="text-sm font-semibold">{index + 1}</span>
                  )}
                </div>
                
                {/* Step label - hidden on mobile, visible on desktop */}
                <span
                  className={cn(
                    "mt-2 text-xs font-medium text-center transition-colors duration-300",
                    // Hide labels on mobile
                    isMobile ? "hidden" : "block",
                    isCurrent
                      ? "text-primary"
                      : isCompleted || isPast
                        ? "text-foreground"
                        : "text-muted-foreground"
                  )}
                >
                  {step.label}
                </span>
                
                {/* Short label only for current step on mobile */}
                {isMobile && isCurrent && (
                  <span className="mt-1.5 text-[10px] font-medium text-primary text-center max-w-[50px] truncate">
                    {step.label}
                  </span>
                )}
              </div>
              
              {/* Connector line */}
              {index < steps.length - 1 && (
                <div className={cn(
                  "flex-1 h-0.5 mx-1 md:mx-2",
                  isMobile ? "-mt-1" : "-mt-6"
                )}>
                  <div
                    className={cn(
                      "h-full transition-all duration-500",
                        isPast || isCompleted
                        ? "bg-primary"
                        : isCurrent
                          ? "bg-gradient-to-r from-primary to-accent"
                          : "bg-muted"
                    )}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CheckoutStepper;
