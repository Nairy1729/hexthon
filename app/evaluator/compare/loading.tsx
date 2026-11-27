import { ListSkeleton } from "@/components/shell/Skeletons";

export default function Loading() {
  return <ListSkeleton title="Compare candidates" rows={6} />;
}