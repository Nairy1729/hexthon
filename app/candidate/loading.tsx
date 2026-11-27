import { ListSkeleton } from "@/components/shell/Skeletons";

export default function Loading() {
  return <ListSkeleton title="Choose a challenge" rows={3} />;
}