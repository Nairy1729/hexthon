import { ListSkeleton } from "@/components/shell/Skeletons";

export default function Loading() {
  return <ListSkeleton title="Candidates" rows={8} />;
}