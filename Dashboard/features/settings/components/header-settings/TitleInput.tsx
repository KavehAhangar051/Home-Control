import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface TitleInputProps {
  headerTitle: string;
  setHeaderTitle: (val: string) => void;
}

export default function TitleInput({ headerTitle, setHeaderTitle }: TitleInputProps) {
  const handleResetTitle = () => setHeaderTitle("کنترل‌گر هوشمند خانه");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="dashboard-header-title" className="font-semibold text-sm text-text-primary">
          عنوان هدر
        </Label>
        <button
          type="button"
          onClick={handleResetTitle}
          className="min-h-8 rounded-md px-1.5 text-xs text-text-secondary hover:text-text-primary transition-colors underline decoration-dotted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          بازنشانی عنوان
        </button>
      </div>
      <Input
        id="dashboard-header-title"
        type="text"
        value={headerTitle}
        onChange={(e) => setHeaderTitle(e.target.value)}
        maxLength={50}
        className="h-11 w-full px-3 text-base sm:text-sm text-right bg-bg-main border-border-color text-text-primary rounded-xl focus:border-accent3"
        placeholder="مثال: کنترل‌گر هوشمند خانه"
      />
    </div>
  );
}
