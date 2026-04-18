import { useState } from "react";
import type { Product } from "@/data/products";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShoppingCart } from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import { Link } from "react-router-dom";
import { formatCurrencyBRL } from "@/lib/currency";

interface QuickViewModalProps {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const QuickViewModal = ({ product, open, onOpenChange }: QuickViewModalProps) => {
  const { addToCart, isAuthenticated } = useCart();
  const [quantity, setQuantity] = useState(1);

  const handleAddToCart = () => {
    if (!product) return;
    addToCart(product, quantity);
    setQuantity(1);
  };

  if (!product) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Visualizacao Rapida</DialogTitle>
        </DialogHeader>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="relative">
            <img src={product.image} alt={product.name} className="w-full h-auto rounded-lg object-cover" />
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="text-2xl font-bold mb-2">{product.name}</h2>
              <p className="text-muted-foreground">por {product.artist}</p>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-primary">{formatCurrencyBRL(product.price)}</span>
            </div>

            <Badge variant="secondary">{product.category}</Badge>
            <p className="text-sm text-muted-foreground">{product.description}</p>

            <div>
              <h4 className="font-semibold mb-2">Materiais:</h4>
              <div className="flex flex-wrap gap-2">
                {product.materials.map((material) => (
                  <Badge key={material} variant="outline">
                    {material}
                  </Badge>
                ))}
              </div>
            </div>

            {product.dimensions && (
              <div>
                <h4 className="font-semibold mb-1">Dimensoes:</h4>
                <p className="text-sm text-muted-foreground">{product.dimensions}</p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Estoque:</span>
              <Badge variant={product.stock > 5 ? "secondary" : "destructive"}>{product.stock} disponivel</Badge>
            </div>

            <p className="text-xs text-muted-foreground">Pagamento e entrega sao combinados com o artesao no checkout.</p>

            <div className="space-y-2">
              <Label htmlFor="quick-quantity">Quantidade</Label>
              <Input
                id="quick-quantity"
                type="number"
                min="1"
                max={product.stock}
                value={quantity}
                onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 1)}
              />
            </div>

            <div className="flex gap-2">
              <Button onClick={handleAddToCart} className="flex-1" disabled={!isAuthenticated || product.stock === 0}>
                <ShoppingCart className="h-4 w-4 mr-2" />
                {isAuthenticated ? "Adicionar ao Carrinho" : "Entrar para Comprar"}
              </Button>
              <Link to={`/produto/${product.id}`} className="flex-1">
                <Button variant="outline" className="w-full" onClick={() => onOpenChange(false)}>
                  Ver Detalhes
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default QuickViewModal;
