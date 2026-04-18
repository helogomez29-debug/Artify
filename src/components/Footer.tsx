import { Link } from "react-router-dom";
import { Instagram, Facebook, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const Footer = () => {
  return (
    <footer className="border-t bg-muted/30 mt-20">
      <div className="container px-4 md:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-4">
            <h3 className="text-2xl font-bold text-primary">ARTIFY</h3>
            <p className="text-sm text-muted-foreground">
              Conectando artesaos e apreciadores de arte autoral. Cada peca e unica, cada historia e especial.
            </p>
            <div className="flex space-x-2">
              <Button size="icon" variant="ghost">
                <Instagram className="h-5 w-5" />
              </Button>
              <Button size="icon" variant="ghost">
                <Facebook className="h-5 w-5" />
              </Button>
              <Button size="icon" variant="ghost">
                <Mail className="h-5 w-5" />
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-semibold">Navegacao</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/" className="text-muted-foreground hover:text-primary transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/produtos" className="text-muted-foreground hover:text-primary transition-colors">
                  Produtos
                </Link>
              </li>
              <li>
                <Link to="/artesaos" className="text-muted-foreground hover:text-primary transition-colors">
                  Artesaos
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="font-semibold">Suporte</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/cliente" className="text-muted-foreground hover:text-primary transition-colors">
                  Painel do Cliente
                </Link>
              </li>
              <li>
                <Link to="/vendedor" className="text-muted-foreground hover:text-primary transition-colors">
                  Painel do Vendedor
                </Link>
              </li>
              <li>
                <Link to="/auth" className="text-muted-foreground hover:text-primary transition-colors">
                  Login / Cadastro
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="font-semibold">Newsletter</h4>
            <p className="text-sm text-muted-foreground">Receba novidades e comunicados da plataforma.</p>
            <div className="flex gap-2">
              <Input type="email" placeholder="Seu e-mail" className="bg-background" />
              <Button>Enviar</Button>
            </div>
          </div>
        </div>

        <div className="border-t mt-8 pt-8 text-center text-sm text-muted-foreground">
          <p>© 2026 ARTIFY. Todos os direitos reservados.</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
