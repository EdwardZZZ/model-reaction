import assert from 'node:assert/strict';
import { createModel, SKIP_REACTION } from 'model-reaction';

interface Product {
  price: number;
  quantity: number;
  total: number;
  discount: number;
  quoteEnabled: boolean;
  finalTotal: number;
}

let quoteNotifications = 0;
// 定义带反应的模型架构
const productModel = createModel<Product>({
  price: {
    type: 'number',
    default: 0
  },
  quantity: {
    type: 'number',
    default: 0
  },
  total: {
    type: 'number',
    default: 0,
    reaction: {
      fields: ['price', 'quantity'],
      computed: (values) => values.price * values.quantity,
      action: [({ field, value }) => {
        console.log(`${field} 更新为: ${value}`);
      }]
    }
  },
  discount: {
    type: 'number',
    default: 0
  },
  quoteEnabled: { type: 'boolean', default: true },
  finalTotal: {
    type: 'number',
    default: 0,
    reaction: {
      fields: ['total', 'discount', 'quoteEnabled'],
      computed: ({ total, discount, quoteEnabled }) =>
        quoteEnabled ? total * (1 - discount / 100) : SKIP_REACTION,
      action: [({ field, value }) => {
        quoteNotifications++;
        console.log(`${field} 更新为: ${value}`);
      }]
    }
  }
}, {
  debounceReactions: 100,
});

// 运行示例
async function runExample() {
  console.log('=== 反应系统示例 ===');

  try {
    // 设置价格和数量
    await productModel.setField('price', 100);
    await productModel.setField('quantity', 5);

    // 等待反应计算
    await productModel.settled();
    console.log('当前总价:', productModel.getField('total'));

    // 设置折扣
    await productModel.setField('discount', 20);
    await productModel.settled();
    console.log('最终支付金额:', productModel.getField('finalTotal'));

    // 暂停报价时，基础总价继续更新，保留上一份报价，也不再通知。
    const beforePause = quoteNotifications;
    await productModel.setFields({ quoteEnabled: false, price: 120 });
    await productModel.settled();
    assert.equal(productModel.data.total, 600);
    assert.equal(productModel.data.finalTotal, 400);
    assert.equal(quoteNotifications, beforePause);

    await productModel.setField('quoteEnabled', true);
    await productModel.settled();
    assert.equal(productModel.data.finalTotal, 480);
    assert.equal(quoteNotifications, beforePause + 1);
  } finally {
    productModel.dispose();
  }
}

void runExample().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
