'use client'

import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { motion } from 'motion/react'

import { cn } from '@/lib/utils'
import { pressScale, spring } from '@/lib/motion'
import { PRESSABLE_CLASS } from '@/components/motion-ui'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[opacity,background-color,box-shadow,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[unset] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-brand text-brand-foreground shadow-none hover:bg-brand-hover',
        primary: 'bg-brand text-brand-foreground shadow-none hover:bg-brand-hover',
        tonal: 'bg-brand-soft text-brand-text border border-brand-border hover:bg-brand-soft-hover',
        destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline: 'border border-[#D4D4D8] bg-transparent text-[#27272A] shadow-none hover:bg-muted hover:text-foreground dark:border-[#52525B] dark:text-[#E4E4E7]',
        secondary: 'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
        link: 'bg-transparent text-brand-link underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-10 rounded-md px-8',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const MotionButton = motion.button

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, disabled, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }), !asChild && PRESSABLE_CLASS)
    const gold = variant === 'default' || variant === 'primary' || !variant

    if (asChild) {
      return <Slot className={classes} ref={ref} {...props} />
    }

    const icon = size === 'icon'
    return (
      <MotionButton
        className={classes}
        ref={ref}
        disabled={disabled}
        {...(props as React.ComponentProps<typeof MotionButton>)}
        whileHover={disabled || !gold ? undefined : { y: -1 }}
        whileTap={disabled ? undefined : { scale: icon ? pressScale.icon : pressScale.button, transition: spring.snappy }}
        transition={spring.bouncy}
      />
    )
  },
)
Button.displayName = 'Button'

export { Button, buttonVariants }
