import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import ProductForm from '@/components/admin/ProductForm';
import { Button } from '@/components/ui/button';
import { adminProductDetailQuery, productEditPath } from '@/lib/adminProductDetail';
import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isUuid, showAddress } from '@/lib/adminPaths';

/**
 * Full-page product create/edit (/admin/products/new, /admin/products/:id/edit).
 * Replaces the old popup: same ProductForm and save logic, with a sticky
 * Back / Active / Save bar and room for the description editor.
 */
const ProductEditor = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = !id;

  // The address carries the slug (/admin/products/shoe-rack/edit); the product is then loaded by its id,
  // so changing the slug while editing never breaks the page.
  const slugLookup = useQuery({
    queryKey: ['admin-product-slug', id],
    enabled: !isNew && !isUuid(id),
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id').eq('slug', id!).maybeSingle();
      if (error) throw error;
      return (data?.id as string | undefined) ?? null;
    },
  });
  const productId = isUuid(id) ? id! : slugLookup.data ?? '';
  const detail = useQuery({
    ...adminProductDetailQuery(productId),
    enabled: !isNew && !!productId,
    // Keep the form mounted while a save triggers a background refetch.
    placeholderData: (previous) => previous,
  });

  const handleSuccess = (savedId: string, created: boolean) => {
    // A new product continues on its own edit page; updates stay where they are.
    if (created) navigate(productEditPath(savedId), { replace: true });
  };
  const slug = detail.data?.slug;
  useEffect(() => { if (slug) showAddress(productEditPath(slug)); }, [slug]);

  let body;
  const resolving = !isNew && !isUuid(id) && slugLookup.isPending;
  const notFound = !isNew && !isUuid(id) && slugLookup.isSuccess && !slugLookup.data;
  if (resolving || (!isNew && !!productId && detail.isPending)) {
    body = (
      <div className="flex justify-center py-16" role="status">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  } else if (!isNew && (notFound || detail.isError || slugLookup.isError || !detail.data)) {
    body = (
      <div className="space-y-4 py-16 text-center">
        <p className="text-muted-foreground">প্রোডাক্টটি লোড করা যায়নি।</p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" asChild>
            <Link to="/admin/products"><ArrowLeft className="mr-1 h-4 w-4" /> Products</Link>
          </Button>
          <Button onClick={() => detail.refetch()}>Try again</Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="mx-auto w-full max-w-5xl">
        <ProductForm
          key={productId || 'new'}
          variant="page"
          product={isNew ? null : detail.data}
          onSuccess={handleSuccess}
        />
      </div>
    );
  }

  return <AdminLayout scrollMain>{body}</AdminLayout>;
};

export default ProductEditor;
