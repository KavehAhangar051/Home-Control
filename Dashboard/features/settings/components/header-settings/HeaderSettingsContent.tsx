import TitleInput from "./TitleInput";

interface HeaderSettingsContentProps {
  headerTitle: string;
  setHeaderTitle: (val: string) => void;
}

export default function HeaderSettingsContent({
  headerTitle,
  setHeaderTitle,
}: HeaderSettingsContentProps) {
  return (
    <div className="min-w-0 space-y-3 text-right font-sans">
      <h3 className="heading-item">عنوان هدر</h3>
      <TitleInput headerTitle={headerTitle} setHeaderTitle={setHeaderTitle} />
    </div>
  );
}
