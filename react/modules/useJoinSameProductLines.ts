import { useEffect } from 'react'
import { useApolloClient } from 'react-apollo'
import ClearMessages from 'vtex.checkout-resources/MutationClearOrderFormMessages'
import UpdateItems from 'vtex.checkout-resources/MutationUpdateItems'
import { useOrderForm } from 'vtex.order-manager/OrderForm'
import {
  QueueStatus,
  useOrderQueue,
  useQueueStatus,
} from 'vtex.order-manager/OrderQueue'

import {
  linesAfterJoining,
  linesToJoin,
  saysOnlyThatShippingChanged,
} from './sameProductLines'

// Puts a product that is on several cart lines back on one line, with one
// update of the cart. Which lines, and why they exist, is explained in
// sameProductLines.ts.
//
// Only a cart that Checkout has returned is looked at. While a change is still
// on its way, the cart on the page holds lines that Checkout has not confirmed,
// so nothing is sent until the cart queue is empty again. Without a connection
// order-manager starts the page from the cart it saved in the browser, so
// nothing is sent then either.
const useJoinSameProductLines = () => {
  const { orderForm, loading, setOrderForm } = useOrderForm()
  const { enqueue } = useOrderQueue()
  const queueStatusRef = useQueueStatus()
  const client = useApolloClient()

  useEffect(() => {
    if (
      loading ||
      !navigator.onLine ||
      queueStatusRef.current !== QueueStatus.FULFILLED
    ) {
      return
    }

    const orderItems = linesToJoin(orderForm.items)

    if (!orderItems.length) return

    const update = enqueue(async () => {
      const { data } = await client.mutate({
        mutation: UpdateItems,
        variables: { orderItems, allowedOutdatedData: ['paymentData'] },
      })

      const joined: OrderForm = data.updateItems

      if (!saysOnlyThatShippingChanged(orderForm, joined)) return joined

      // The notice is removed here the way order-manager removes one after
      // showing it. If that fails, the cart goes on with the notice, and
      // order-manager shows and removes it.
      return client
        .mutate({
          mutation: ClearMessages,
          variables: { orderFormId: joined.id },
        })
        .then(
          cleared => cleared.data?.clearOrderFormMessages ?? joined,
          () => joined
        )
    })

    // The page shows the joined lines without waiting for Checkout: a change
    // that the shopper makes meanwhile has to start from them, as explained at
    // linesAfterJoining
    setOrderForm({
      ...orderForm,
      items: linesAfterJoining(orderForm.items, orderItems),
    })

    update.then(
      (joined: OrderForm) => {
        // When another change was made meanwhile, the page takes the cart from
        // the answer to that change
        if (queueStatusRef.current === QueueStatus.FULFILLED) {
          setOrderForm(joined)
        }
      },
      () => {
        // The update failed: the page goes back to the cart that Checkout last
        // returned. That is a change of the cart too, so the update is sent
        // once more, and linesToJoin stops it there.
        if (queueStatusRef.current === QueueStatus.FULFILLED) {
          setOrderForm(orderForm)
        }
      }
    )
  }, [client, enqueue, loading, orderForm, queueStatusRef, setOrderForm])
}

export default useJoinSameProductLines
