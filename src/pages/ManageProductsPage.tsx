import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { EntityStatus, Product, ProductInput } from '../types/admin';
import { useAdminData } from '../hooks/useAdminData';
import { formatShortDate } from '../utils/validation';
import {
  EditIcon,
  InboxEmptyIcon,
  PlusIcon,
  PowerIcon,
  SearchIcon,
} from '../components/Icons';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import './AdminShared.css';

interface ManageProductsPageProps {
  readonly globalSearch?: string;
}

const INITIAL_FORM: ProductInput = {
  name: '',
  description: '',
  status: 'active',
};

export function ManageProductsPage({ globalSearch = '' }: ManageProductsPageProps) {
  const { snapshot, isLoading, createProduct, updateProduct, setProductStatus } = useAdminData();
  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | EntityStatus>('all');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formValues, setFormValues] = useState<ProductInput>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState<Product | null>(null);
  const [isStatusSubmitting, setIsStatusSubmitting] = useState(false);

  const leadCountByProduct = useMemo(() => {
    const counts = new Map<string, number>();
    snapshot.sampleLeads.forEach((lead) => {
      counts.set(lead.productId, (counts.get(lead.productId) ?? 0) + 1);
    });
    return counts;
  }, [snapshot.sampleLeads]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    return snapshot.products.filter((product) => {
      const matchesStatus = statusFilter === 'all' || product.status === statusFilter;
      const matchesSearch =
        !effectiveSearch ||
        product.name.toLowerCase().includes(effectiveSearch) ||
        product.description.toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesSearch;
    });
  }, [snapshot.products, statusFilter, effectiveSearch]);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormValues(INITIAL_FORM);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormValues({
      name: product.name,
      description: product.description,
      status: product.status,
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const closeFormModal = () => {
    if (isSubmitting) return;
    setIsFormOpen(false);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    const result = editingProduct
      ? await updateProduct(editingProduct.id, formValues)
      : await createProduct(formValues);

    setIsSubmitting(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setIsFormOpen(false);
    setEditingProduct(null);
    setFormValues(INITIAL_FORM);
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    const nextStatus: EntityStatus =
      statusTarget.status === 'active' ? 'inactive' : 'active';
    setIsStatusSubmitting(true);
    await setProductStatus(statusTarget.id, nextStatus);
    setIsStatusSubmitting(false);
    setStatusTarget(null);
  };

  const summary = useMemo(() => {
    const total = snapshot.products.length;
    const active = snapshot.products.filter((p) => p.status === 'active').length;
    return { total, active, inactive: total - active };
  }, [snapshot.products]);

  if (isLoading) {
    return (
      <div className="admin-loading" role="status" aria-live="polite">
        <span className="admin-spinner" aria-hidden="true" />
        <span>Loading Products...</span>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Temporary Local Dev Data</span>
          </div>
          <h2 className="admin-banner__title">Product Management</h2>
          <p className="admin-banner__desc">
            Maintain the insurance and financial product catalog available to
            agents and Development Officers when tracking leads.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={openAddModal}>
          <PlusIcon size={16} />
          Add Product
        </button>
      </section>

      <div className="admin-metrics-strip">
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Total Products</span>
          <span className="admin-mini-stat__value">{summary.total}</span>
          <span className="admin-mini-stat__note">Catalog entries</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Active Products</span>
          <span className="admin-mini-stat__value">{summary.active}</span>
          <span className="admin-mini-stat__note">Available for leads</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Inactive Products</span>
          <span className="admin-mini-stat__value">{summary.inactive}</span>
          <span className="admin-mini-stat__note">Retired / paused</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Linked Sample Leads</span>
          <span className="admin-mini-stat__value">{snapshot.sampleLeads.length}</span>
          <span className="admin-mini-stat__note">Across products</span>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar__filters">
          <div className="admin-search">
            <span className="admin-search__icon" aria-hidden="true">
              <SearchIcon size={16} />
            </span>
            <input
              type="search"
              className="admin-search__input"
              placeholder="Search products by name or description..."
              aria-label="Search products"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter products by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'all' | EntityStatus)
            }
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        {(search || statusFilter !== 'all') && (
          <button
            type="button"
            className="btn-secondary btn-secondary--sm"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      <div className="admin-table-card">
        {filteredProducts.length > 0 ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Product Name</th>
                    <th>Description</th>
                    <th>Sample Leads</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((product) => {
                    const leadCount = leadCountByProduct.get(product.id) ?? 0;
                    return (
                      <tr key={product.id}>
                        <td>
                          <p className="admin-cell-title">{product.name}</p>
                        </td>
                        <td style={{ maxWidth: '28rem' }}>
                          <p className="admin-cell-sub">{product.description}</p>
                        </td>
                        <td>
                          <span className="pill pill--count">
                            {leadCount} lead{leadCount === 1 ? '' : 's'}
                          </span>
                        </td>
                        <td>
                          <span className={`pill pill--${product.status}`}>
                            <span className="pill__dot" aria-hidden="true" />
                            {product.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="admin-cell-sub">
                          {formatShortDate(product.updatedAt)}
                        </td>
                        <td>
                          <div className="admin-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEditModal(product)}
                              aria-label={`Edit ${product.name}`}
                            >
                              <EditIcon size={14} />
                              Edit
                            </button>
                            <button
                              type="button"
                              className={`icon-btn ${product.status === 'active' ? 'icon-btn--danger' : 'icon-btn--success'}`}
                              onClick={() => setStatusTarget(product)}
                              aria-label={`${product.status === 'active' ? 'Deactivate' : 'Activate'} ${product.name}`}
                            >
                              <PowerIcon size={14} />
                              {product.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="admin-table-footer">
              <span>
                Showing {filteredProducts.length} of {snapshot.products.length} products
              </span>
              <span>Inactive products remain visible in historical lead records.</span>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No products found</p>
            <p className="empty-state__desc">
              Try clearing your search filter or add a new product to the catalog.
            </p>
          </div>
        )}
      </div>

      <Modal
        isOpen={isFormOpen}
        title={editingProduct ? 'Edit Product' : 'Add Product'}
        subtitle="Provide a unique product name and clear description."
        onClose={closeFormModal}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={closeFormModal}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="product-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Saving...'
                : editingProduct
                  ? 'Save Changes'
                  : 'Create Product'}
            </button>
          </>
        }
      >
        <form id="product-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="product-name" className="form-field__label">
              Product Name<span className="form-field__required">*</span>
            </label>
            <input
              id="product-name"
              type="text"
              className="form-field__input"
              placeholder="e.g. Term Life Shield"
              value={formValues.name}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, name: event.target.value }))
              }
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="product-description" className="form-field__label">
              Description<span className="form-field__required">*</span>
            </label>
            <textarea
              id="product-description"
              className="form-field__textarea"
              placeholder="Describe the coverage, target audience, or key features..."
              value={formValues.description}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, description: event.target.value }))
              }
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="product-status" className="form-field__label">
              Status
            </label>
            <select
              id="product-status"
              className="form-field__select"
              value={formValues.status}
              onChange={(event) =>
                setFormValues((prev) => ({
                  ...prev,
                  status: event.target.value as EntityStatus,
                }))
              }
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title={
          statusTarget?.status === 'active' ? 'Deactivate Product' : 'Activate Product'
        }
        message={
          statusTarget?.status === 'active'
            ? `Deactivate "${statusTarget.name}"? Existing lead references will be preserved, but it will be marked inactive in the catalog.`
            : `Reactivate "${statusTarget?.name ?? ''}"? It will be available in the active product catalog.`
        }
        confirmLabel={
          statusTarget?.status === 'active' ? 'Deactivate Product' : 'Activate Product'
        }
        tone={statusTarget?.status === 'active' ? 'warning' : 'primary'}
        isSubmitting={isStatusSubmitting}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
