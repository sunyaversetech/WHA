"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import Link from "next/link";
import { ArrowLeft, ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import TiptapEditor from "./TiptapEditor";
import {
  useCreateBlog,
  useSuperAdminGetBlog,
  useUpdateBlog,
  useUploadBlogImage,
} from "@/services/super-admin-blog.service";
import { BlogType } from "@/services/blog.service";
import { BLOG_ADMIN_EMAIL } from "@/lib/constants/blog";

function BlogEditorForm({ blogId, initialBlog }: { blogId?: string; initialBlog?: BlogType }) {
  const router = useRouter();
  const isEdit = !!blogId;

  const { mutate: createBlog, isPending: isCreating } = useCreateBlog();
  const { mutate: updateBlog, isPending: isUpdating } = useUpdateBlog();
  const { mutate: uploadImage, isPending: isUploadingCover } = useUploadBlogImage();

  const coverInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(initialBlog?.title ?? "");
  const [excerpt, setExcerpt] = useState(initialBlog?.excerpt ?? "");
  const [content, setContent] = useState(initialBlog?.content ?? "");
  const [coverImage, setCoverImage] = useState(initialBlog?.coverImage ?? "");
  const [category, setCategory] = useState(initialBlog?.category ?? "General");
  const [tagsInput, setTagsInput] = useState((initialBlog?.tags ?? []).join(", "));
  const [seoDescription, setSeoDescription] = useState(initialBlog?.seo_description ?? "");
  const [status, setStatus] = useState<"draft" | "published">(initialBlog?.status ?? "draft");

  const handleCoverFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const formData = new FormData();
    formData.append("image", file);
    uploadImage(formData, {
      onSuccess: (res) => setCoverImage(res.data.url),
      onError: () => toast.error("Failed to upload cover image"),
    });
  };

  const handleSave = (nextStatus: "draft" | "published") => {
    if (!title.trim()) return toast.error("Title is required");
    if (!content.trim() || content === "<p></p>")
      return toast.error("Content cannot be empty");
    if (!coverImage) return toast.error("Please add a cover image");

    const payload = {
      title: title.trim(),
      excerpt: excerpt.trim(),
      content,
      coverImage,
      category: category.trim() || "General",
      tags: tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      status: nextStatus,
      seo_description: seoDescription.trim(),
    };

    const onSuccess = () => {
      toast.success(isEdit ? "Blog updated" : "Blog created");
      router.push("/super-admin/blogs");
    };
    const onError = () => toast.error("Failed to save blog");

    if (isEdit) {
      updateBlog({ id: blogId!, ...payload }, { onSuccess, onError });
    } else {
      createBlog(payload, { onSuccess, onError });
    }
  };

  const isSaving = isCreating || isUpdating;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-16">
      <div className="flex flex-col gap-2">
        <Link
          href="/super-admin/blogs"
          className="inline-flex w-fit items-center gap-1 rounded text-[13px] font-semibold text-wha-blue-dark hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
          <ArrowLeft aria-hidden="true" size={14} />
          All posts
        </Link>
        <h1 className="m-0 font-display text-[26px] font-bold leading-tight text-wha-navy">
          {isEdit ? "Edit blog post" : "New blog post"}
        </h1>
        <p className="m-0 text-sm text-wha-muted">
          Write and publish SEO content for What&apos;s Happening Australia.
        </p>
      </div>

      <div className="space-y-6 rounded-2xl border border-[#E8EDF5] bg-white p-5 sm:p-7">
      {/* Cover image */}
      <div>
        <span className="mb-2 block text-sm font-semibold text-wha-navy">
          Cover image
        </span>
        {coverImage ? (
          <div className="relative aspect-[16/7] w-full overflow-hidden rounded-xl bg-muted">
            <Image src={coverImage} alt="Cover" fill className="object-cover" />
            <button
              type="button"
              onClick={() => setCoverImage("")}
              aria-label="Remove cover image"
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">
              <X size={16} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={isUploadingCover}
            onClick={() => coverInputRef.current?.click()}
            className="flex aspect-[16/7] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            {isUploadingCover ? (
              <Loader2 className="animate-spin" />
            ) : (
              <>
                <ImagePlus size={28} />
                <span className="text-sm font-medium">Upload cover image</span>
              </>
            )}
          </button>
        )}
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleCoverFile}
        />
      </div>

      {/* Title */}
      <div>
        <label htmlFor="blog-title" className="mb-2 block text-sm font-semibold text-wha-navy">Title</label>
        <Input
          id="blog-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="How to grow your local business online"
          className="h-12 text-lg"
        />
      </div>

      {/* Excerpt */}
      <div>
        <label htmlFor="blog-excerpt" className="mb-2 block text-sm font-semibold text-wha-navy">Excerpt</label>
        <Textarea
          id="blog-excerpt"
          value={excerpt}
          onChange={(e) => setExcerpt(e.target.value)}
          placeholder="A short summary shown on the blog listing page"
          maxLength={280}
          className="min-h-20"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="blog-category" className="mb-2 block text-sm font-semibold text-wha-navy">Category</label>
          <Input
            id="blog-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Guides, News, Business Tips…"
          />
        </div>
        <div>
          <label htmlFor="blog-tags" className="mb-2 block text-sm font-semibold text-wha-navy">
            Tags (comma separated)
          </label>
          <Input
            id="blog-tags"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="marketing, small business"
          />
        </div>
      </div>

      {/* Content editor */}
      <div>
        <span className="mb-2 block text-sm font-semibold text-wha-navy">Content</span>
        <TiptapEditor content={content} onChange={setContent} />
      </div>

      {/* SEO */}
      <div>
        <label htmlFor="blog-seo" className="mb-2 block text-sm font-semibold text-wha-navy">
          SEO description
        </label>
        <Textarea
          id="blog-seo"
          value={seoDescription}
          onChange={(e) => setSeoDescription(e.target.value)}
          placeholder="Shown in search engine results (max 160 characters)"
          maxLength={160}
          className="min-h-16"
        />
      </div>

      <div>
        <label htmlFor="blog-status" className="mb-2 block text-sm font-semibold text-wha-navy">Status</label>
        <Select value={status} onValueChange={(v) => setStatus(v as "draft" | "published")}>
          <SelectTrigger id="blog-status" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="published">Published</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex justify-end gap-3 border-t border-[#EDF0F6] pt-6">
        <Button
          variant="outline"
          disabled={isSaving}
          className="h-10 rounded-full border-[1.5px] border-wha-navy px-[18px] font-semibold text-wha-navy"
          onClick={() => handleSave("draft")}>
          Save as draft
        </Button>
        <Button
          disabled={isSaving}
          className="h-10 rounded-full bg-wha-navy px-[18px] font-semibold text-white hover:bg-wha-navy-2"
          onClick={() => handleSave("published")}>
          {isSaving ? <Loader2 className="animate-spin" /> : "Publish"}
        </Button>
      </div>
      </div>
    </div>
  );
}

export default function BlogEditor({ blogId }: { blogId?: string }) {
  const { data: session } = useSession();
  const isEdit = !!blogId;
  const { data: existing, isLoading } = useSuperAdminGetBlog(blogId || "");

  if (session && session.user?.email?.toLowerCase() !== BLOG_ADMIN_EMAIL) {
    return (
      <div className="rounded-2xl border border-dashed border-wha-line-2 bg-white p-8 text-center text-wha-muted">
        Only the blog owner account can manage blog posts.
      </div>
    );
  }

  if (isEdit && isLoading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Keyed by blog id so switching between posts (or from create -> edit)
  // remounts the form with fresh initial state, instead of needing an
  // effect to re-sync useState from newly-fetched data.
  return (
    <BlogEditorForm
      key={blogId || "new"}
      blogId={blogId}
      initialBlog={existing?.data}
    />
  );
}
