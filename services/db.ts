
import { Client, Product, Order, User, AuditLog, InventoryItem, RecipeItem, DeliveryDriver, OrderStatus, SaleType, TableSession, OrderItem, Waiter } from '../types';

const DB_NAME = 'DeliveryFastDB';
const DB_VERSION = 4; // Incremented for Waiters
const AUTH_KEY = 'delivery_fast_auth';

export interface BusinessSettings {
  name: string;
  cnpj: string;
  address: string;
  phone: string;
  deliveryFee: string;
  tableCount: number;
}

const DEFAULT_SETTINGS: BusinessSettings = {
  name: 'Fast Food Express',
  cnpj: '12.345.678/0001-90',
  address: 'Av. Paulista, 1000 - São Paulo, SP',
  phone: '(11) 98888-7777',
  deliveryFee: 'R$ 8,00',
  tableCount: 10
};

class LocalDBService {
  private db: IDBDatabase | null = null;

  private async getDB(): Promise<IDBDatabase> {
    if (this.db) return this.db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('clients')) db.createObjectStore('clients', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('orders')) db.createObjectStore('orders', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('users')) db.createObjectStore('users', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('inventory')) db.createObjectStore('inventory', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('drivers')) db.createObjectStore('drivers', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('auditLogs')) db.createObjectStore('auditLogs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('tableSessions')) db.createObjectStore('tableSessions', { keyPath: 'tableNumber' });
        if (!db.objectStoreNames.contains('waiters')) db.createObjectStore('waiters', { keyPath: 'id' });
        
        const transaction = (event.currentTarget as IDBOpenDBRequest).transaction;
        if (transaction) {
          const userStore = transaction.objectStore('users');
          userStore.put({
            id: 'admin-master',
            name: 'Admin Master',
            email: 'admin@fast.com',
            password: '@F81152655f',
            permissions: ['dashboard', 'pos', 'sales-monitor', 'tables', 'kitchen', 'crm', 'inventory', 'logistics', 'settings'],
            createdAt: new Date().toISOString()
          });
        }
      };

      request.onsuccess = () => {
        this.db = request.result;
        resolve(request.result);
      };

      request.onerror = () => reject(request.error);
    });
  }

  private async getAll<T>(storeName: string): Promise<T[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  private async put<T>(storeName: string, data: T): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.put(data);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  private async delete(storeName: string, id: any): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // Waiters
  public async getWaiters(): Promise<Waiter[]> { return this.getAll<Waiter>('waiters'); }
  public async saveWaiter(waiter: Waiter) { await this.put('waiters', waiter); }
  public async deleteWaiter(id: string) { await this.delete('waiters', id); }

  // Table Management
  public async getTableSessions(): Promise<TableSession[]> { return this.getAll<TableSession>('tableSessions'); }
  public async saveTableSession(session: TableSession) { await this.put('tableSessions', session); }
  public async deleteTableSession(tableNumber: number) { await this.delete('tableSessions', tableNumber); }

  public async logAction(user: User | null, action: AuditLog['action'], details: string) {
    const log: AuditLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: user?.id || 'SYSTEM',
      userName: user?.name || 'Sistema',
      action,
      details
    };
    await this.put('auditLogs', log);
  }

  public async resetDatabase(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    return new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => {
        localStorage.removeItem(AUTH_KEY);
        resolve();
      };
      req.onerror = () => reject(new Error("Erro ao deletar banco de dados"));
      req.onblocked = () => {
        // Se estiver bloqueado, tenta limpar o localStorage e resolve de qualquer forma
        localStorage.removeItem(AUTH_KEY);
        resolve();
      };
    });
  }

  getCurrentSession(): { user: User; timestamp: number } | null {
    const saved = localStorage.getItem(AUTH_KEY);
    return saved ? JSON.parse(saved) : null;
  }

  public async login(email: string, pass: string): Promise<User | null> {
    const users = await this.getAll<User>('users');
    const user = users.find(u => u.email === email && u.password === pass);
    if (user) {
      localStorage.setItem(AUTH_KEY, JSON.stringify({ user, timestamp: Date.now() }));
      await this.logAction(user, 'LOGIN', `Usuário ${user.name} acessou o sistema.`);
      return user;
    }
    return null;
  }

  public async logout() { 
    const session = this.getCurrentSession();
    if (session) await this.logAction(session.user, 'LOGOUT', `Usuário ${session.user.name} saiu do sistema.`);
    localStorage.removeItem(AUTH_KEY); 
  }

  // Drivers
  public async getDrivers(): Promise<DeliveryDriver[]> { return this.getAll<DeliveryDriver>('drivers'); }
  public async saveDriver(driver: DeliveryDriver) { await this.put('drivers', driver); }
  public async deleteDriver(id: string) { await this.delete('drivers', id); }

  // Inventory
  public async getInventory(): Promise<InventoryItem[]> { return this.getAll<InventoryItem>('inventory'); }
  public async saveInventoryItem(item: InventoryItem) { await this.put('inventory', item); }
  public async deleteInventoryItem(id: string) { await this.delete('inventory', id); }

  // Products
  public async getProducts(): Promise<Product[]> { return this.getAll<Product>('products'); }
  public async saveProduct(product: Product) { await this.put('products', product); }
  public async deleteProduct(id: string) { await this.delete('products', id); }
  public async updateProductRecipe(productId: string, recipe: RecipeItem[]) {
    const products = await this.getProducts();
    const prod = products.find(p => p.id === productId);
    if (prod) {
      prod.recipe = recipe;
      await this.saveProduct(prod);
    }
  }

  // Orders
  public async getOrders(): Promise<Order[]> { return this.getAll<Order>('orders'); }
  
  public async validateStockForOrder(items: { productId: string, quantity: number }[]): Promise<{ valid: boolean, message?: string }> {
    const inventory = await this.getInventory();
    const products = await this.getProducts();
    
    for (const item of items) {
      const prod = products.find(p => p.id === item.productId);
      if (!prod?.recipe) continue;
      for (const r of prod.recipe) {
        const invI = inventory.find(i => i.id === r.inventoryItemId);
        if (invI) {
          const needed = r.quantity * item.quantity * r.wasteFactor;
          if (invI.quantity < needed) return { valid: false, message: `Falta ${invI.name}` };
        }
      }
    }
    return { valid: true };
  }

  public async deductStockFromOrder(order: Order | { items: OrderItem[] }) {
    const inventory = await this.getInventory();
    const products = await this.getProducts();
    
    for (const item of order.items) {
      const prod = products.find(p => p.id === item.productId);
      if (!prod?.recipe) continue;
      for (const r of prod.recipe) {
        const invI = inventory.find(i => i.id === r.inventoryItemId);
        if (invI) {
          invI.quantity -= (r.quantity * item.quantity * r.wasteFactor);
          await this.saveInventoryItem(invI);
        }
      }
    }
  }

  public async saveOrder(order: Order, user: User) {
    const orders = await this.getOrders();
    const exists = orders.some(o => o.id === order.id);
    
    if (!exists) {
      await this.deductStockFromOrder(order);
      await this.logAction(user, 'CREATE_ORDER', `Venda ${order.id} lançada.`);
      
      if (order.clientId !== 'ANONYMOUS') {
        const clients = await this.getClients();
        const client = clients.find(c => c.id === order.clientId);
        if (client) {
          client.totalOrders = (client.totalOrders || 0) + 1;
          client.lastOrderDate = new Date().toLocaleDateString('pt-BR');
          await this.saveClient(client);
        }
      }
    } else {
      await this.logAction(user, 'EDIT_ORDER', `Pedido ${order.id} editado.`);
    }
    await this.put('orders', order);
  }

  public async updateOrderStatus(orderId: string, status: OrderStatus, user: User, driverId?: string) {
    const orders = await this.getOrders();
    const order = orders.find(o => o.id === orderId);
    if (order) {
      order.status = status;
      if (driverId) order.driverId = driverId;
      await this.put('orders', order);
      await this.logAction(user, 'EDIT_ORDER', `Status do pedido ${orderId} alterado para ${status}.`);
    }
  }

  public async deleteOrder(id: string, user: User) {
    await this.delete('orders', id);
    await this.logAction(user, 'DELETE_ORDER', `Pedido ${id} removido.`);
  }

  // Settings
  public async getSettings(): Promise<BusinessSettings> {
    const db = await this.getDB();
    return new Promise((resolve) => {
      const transaction = db.transaction('settings', 'readonly');
      const store = transaction.objectStore('settings');
      const request = store.get('main');
      request.onsuccess = () => resolve(request.result?.data || DEFAULT_SETTINGS);
      request.onerror = () => resolve(DEFAULT_SETTINGS);
    });
  }

  public async saveSettings(s: BusinessSettings) {
    await this.put('settings', { key: 'main', data: s });
  }

  // Users & CRM
  public async getUsers(): Promise<User[]> { return this.getAll<User>('users'); }
  public async saveUser(u: User) { await this.put('users', u); }
  public async deleteUser(id: string) { await this.delete('users', id); }

  public async getClients(): Promise<Client[]> { return this.getAll<Client>('clients'); }
  public async saveClient(c: Client) { await this.put('clients', c); }
  public async deleteClient(id: string) { await this.delete('clients', id); }

  public async getAuditLogs(): Promise<AuditLog[]> { 
    const logs = await this.getAll<AuditLog>('auditLogs');
    return logs.sort((a,b) => b.timestamp.localeCompare(a.timestamp));
  }
}

export const db = new LocalDBService();
