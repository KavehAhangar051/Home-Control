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
    <div className="@container/header-settings min-w-0 space-y-3 text-start font-sans @max-xs/header-settings:space-y-2">
      <h3 className="heading-item min-w-0 break-words">عنوان هدر</h3>
      <TitleInput headerTitle={headerTitle} setHeaderTitle={setHeaderTitle} />
    </div>
  );
}
