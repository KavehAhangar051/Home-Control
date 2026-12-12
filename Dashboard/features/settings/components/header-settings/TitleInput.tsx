import { Button } from "@/components/ui/button";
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
        <Label htmlFor="dashboard-header-title" className="text-sm font-semibold text-text-primary">
          متن عنوان
        </Label>
        <Button
          type="button"
          variant="outline"
          size="default"
          onClick={handleResetTitle}
          className="min-h-11 shrink-0 rounded-lg px-3 text-xs font-medium"
        >
          بازنشانی عنوان
        </Button>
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
