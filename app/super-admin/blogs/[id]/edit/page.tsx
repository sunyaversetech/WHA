import BlogEditor from "@/components/SuperAdmin/Blog/BlogEditor";

type Props = { params: Promise<{ id: string }> };

export default async function EditBlogPage({ params }: Props) {
  const { id } = await params;
  return <BlogEditor blogId={id} />;
}
