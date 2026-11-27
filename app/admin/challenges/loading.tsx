import { ListSkeleton } from "@/components/shell/Skeletons";

export default function Loading() {
  return <ListSkeleton title="Challenges" rows={3} />;
}