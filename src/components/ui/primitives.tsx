import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#232836] bg-[#12151C] text-[#F3F5F8] shadow-sm",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-start justify-between gap-4 border-b border-[#232836] px-5 py-4", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardContent({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-5", className)} {...props}>
      {children}
    </div>
  );
}

const BADGE_VARIANTS = {
  neutral: "border-[#2A3042] bg-[#171B24] text-[#94A3B8]",
  accent: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  sky: "border-sky-500/30 bg-sky-500/10 text-sky-300",
} as const;

export function Badge({
  variant = "neutral",
  className,
  children,
}: {
  variant?: keyof typeof BADGE_VARIANTS;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium leading-5",
        BADGE_VARIANTS[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

const BUTTON_VARIANTS = {
  primary:
    "bg-[#3B82F6] text-white hover:bg-[#2563EB] border border-blue-400/20 shadow-sm",
  secondary:
    "bg-[#171B24] text-[#F3F5F8] hover:bg-[#1E2431] border border-[#2B3244]",
  ghost:
    "bg-transparent text-[#94A3B8] hover:bg-[#171B24] hover:text-[#F3F5F8] border border-transparent",
  danger:
    "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30",
  emerald:
    "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30",
} as const;

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: "sm" | "md" | "lg";
}) {
  const sizes = {
    sm: "min-h-[34px] px-3 py-1.5 text-xs",
    md: "min-h-[40px] px-4 py-2 text-sm",
    lg: "min-h-[44px] px-5 py-2.5 text-sm",
  };
  return (
    <button
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50",
        BUTTON_VARIANTS[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "min-h-[40px] w-full rounded-lg border border-[#2A3042] bg-[#0E1117] px-3 py-2 text-sm text-[#F3F5F8] placeholder:text-[#64748B] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/40",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "min-h-[40px] w-full rounded-lg border border-[#2A3042] bg-[#0E1117] px-3 py-2 text-sm text-[#F3F5F8] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/40",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-lg border border-[#2A3042] bg-[#0E1117] px-3 py-2 text-sm text-[#F3F5F8] placeholder:text-[#64748B] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/40",
        className
      )}
      {...props}
    />
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#F3F5F8] sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2A3042] bg-[#0E1117]/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-[#2A3042] bg-[#171B24] text-[#94A3B8]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#F3F5F8]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#94A3B8]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="flex min-h-screen bg-[#0B0D11]">
      <div className="hidden w-60 border-r border-[#232836] bg-[#0E1016] p-4 lg:block">
        <div className="h-8 w-36 animate-pulse rounded-md bg-[#171B24]" />
        <div className="mt-6 space-y-2">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-9 w-full animate-pulse rounded-lg bg-[#171B24]/70" />
          ))}
        </div>
      </div>
      <div className="flex-1 p-6">
        <div className="h-10 w-64 animate-pulse rounded-lg bg-[#171B24]" />
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-28 animate-pulse rounded-xl bg-[#12151C]" />
          ))}
        </div>
      </div>
    </div>
  );
}
