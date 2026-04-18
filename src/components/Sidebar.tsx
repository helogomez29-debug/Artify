import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, ChevronRight, Heart, Home, ShoppingBag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useDatabaseProducts } from "@/hooks/useDatabaseProducts";
import {
  Sidebar as SidebarUI,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";

const Sidebar = () => {
  const location = useLocation();
  const { data: products = [] } = useDatabaseProducts();
  const [expandedCategories, setExpandedCategories] = useState<string[]>([]);

  const categories = useMemo(() => {
    const categoryNames = Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    return categoryNames.map((name) => ({
      name,
      count: products.filter((p) => p.category === name).length,
    }));
  }, [products]);

  const toggleCategory = (category: string) => {
    setExpandedCategories((prev) => (prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]));
  };

  return (
    <SidebarUI collapsible="icon" className="border-r-2">
      <SidebarHeader className="border-b-2 border-primary/20 px-4 py-6 bg-background">
        <div className="flex items-center gap-3">
          <img
            src="/artify-logo-tab.jpeg"
            alt="Logo ARTIFY"
            className="h-10 w-10 object-contain"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
          <div className="flex-1 group-data-[collapsible=icon]:hidden">
            <h2 className="font-display text-2xl font-bold text-primary">ARTIFY</h2>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navegacao</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={location.pathname === "/"}>
                  <Link to="/">
                    <Home className="h-4 w-4" />
                    <span>Inicio</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={location.pathname === "/produtos"}>
                  <Link to="/produtos">
                    <ShoppingBag className="h-4 w-4" />
                    <span>Produtos</span>
                    <Badge variant="secondary" className="ml-auto group-data-[collapsible=icon]:hidden">
                      {products.length}
                    </Badge>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={location.pathname === "/artesaos" && new URLSearchParams(location.search).get("tab") === "seguindo"}
                >
                  <Link to="/artesaos?tab=seguindo">
                    <Heart className="h-4 w-4" />
                    <span>Seguindo</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Categorias</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {categories.map((category) => {
                const isExpanded = expandedCategories.includes(category.name);
                const isActive = location.search.includes(`category=${category.name}`);

                return (
                  <SidebarMenuItem key={category.name}>
                    <SidebarMenuButton onClick={() => toggleCategory(category.name)} isActive={isActive}>
                      {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      <span>{category.name}</span>
                      <Badge variant="secondary" className="ml-auto group-data-[collapsible=icon]:hidden">
                        {category.count}
                      </Badge>
                    </SidebarMenuButton>
                    {isExpanded ? (
                      <SidebarMenuSub>
                        {products
                          .filter((p) => p.category === category.name)
                          .slice(0, 3)
                          .map((product) => (
                            <SidebarMenuSubItem key={product.id}>
                              <SidebarMenuSubButton asChild>
                                <Link to={`/produto/${product.id}`}>
                                  <img src={product.image} alt={product.name} className="h-5 w-5 rounded object-cover" />
                                  <span className="truncate">{product.name}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                      </SidebarMenuSub>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-4">
        <p className="text-xs text-muted-foreground text-center group-data-[collapsible=icon]:hidden">© 2026 ARTIFY</p>
      </SidebarFooter>
    </SidebarUI>
  );
};

export default Sidebar;
