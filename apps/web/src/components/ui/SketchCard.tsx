import React from "react";

interface SketchCardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

const padMap = { none: "", sm: "p-4", md: "p-6", lg: "p-8" };

export function SketchCard({ children, className, hover = true, padding = "md" }: SketchCardProps) {
  return (
    <div
      className={`sketch-card ${padMap[padding]} ${
        hover ? "hover:border-sketch-border" : ""
      } ${className ?? ""}`}
    >
      {children}
    </div>
  );
}
