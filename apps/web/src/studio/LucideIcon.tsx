import { icons as lucideIcons } from "@iconify-json/lucide";
import { getIconData, iconToSVG } from "@iconify/utils";

type LucideIconProps = {
  name: string;
  className?: string;
};

export function LucideIcon({ name, className = "toolbar-icon" }: LucideIconProps) {
  const data = getIconData(lucideIcons, name);
  if (!data) {
    return null;
  }
  const rendered = iconToSVG(data);
  return (
    <svg
      className={className}
      viewBox={rendered.attributes.viewBox}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: rendered.body }}
    />
  );
}
