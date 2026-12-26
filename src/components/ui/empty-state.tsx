import type { ComponentType, ReactNode, SVGProps } from "react";

export function EmptyState({
  icon: IconComponent,
  title,
  children,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blush text-berry">
        <IconComponent className="h-6 w-6" aria-hidden />
      </span>
      <p className="font-semibold text-gray-900">{title}</p>
      {children && <div className="max-w-sm text-sm text-gray-600">{children}</div>}
    </div>
  );
}
