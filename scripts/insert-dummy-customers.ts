import "dotenv/config";
import oracledb from "oracledb";

async function main() {
  const conn = await oracledb.getConnection({
    user: process.env.ORACLE_USER!,
    password: process.env.ORACLE_PASSWORD!,
    connectionString: `${process.env.ORACLE_HOST}:${process.env.ORACLE_PORT}/${process.env.ORACLE_SERVICE}`,
  });

  try {
    const firstNames = [
      "Aarav","Vivaan","Aditya","Arjun","Sai","Rohan","Vihaan","Krishna","Ayaan","Reyansh",
      "Ananya","Diya","Ishita","Nisha","Priya","Kavya","Meera","Riya","Sneha","Tanya",
      "Rahul","Vikram","Sanjay","Manoj","Suresh","Rajesh","Amit","Deepak","Nitin","Karan",
      "Pooja","Shreya","Neha","Divya","Anjali","Swati","Geeta","Sunita","Rekha","Lata",
      "Vikas","Ravi","Gaurav","Tarun","Nikhil","Aakash","Ganesh","Mohan","Hitesh","Prakash",
      "Mangesh","Ramesh","Dinesh","Paresh","Haresh","Bhavesh","Yogesh","Rakesh","Jignesh","Keyur",
      "Parth","Nisarg","Himanshu","Sachin","Abhishek","Chetan","Darshan","Jatin","Kapil","Mukesh",
      "Ashwin","Bharat","Chirag","Dhaval","Gopal","Hardik","Jay","Kiran","Lalit","Mayur",
      "Om","Pranav","Rajan","Shankar","Tejas","Umesh","Varun","Waman","Yash","Zuben",
      "Ganesh","Ishaan","Jai","Keshav","Lakshya","Milind","Naman","Omkar","Pratik","Rudra"
    ];
    const lastNames = [
      "Sharma","Patel","Kumar","Singh","Reddy","Nair","Iyer","Mishra","Joshi","Desai",
      "Gupta","Mehta","Shah","Bose","Chatterjee","Banerjee","Mukherjee","Das","Sen","Ghosh",
      "Verma","Tiwari","Pandey","Srivastava","Rao","Prasad","Menon","Pillai","Kapoor","Malhotra",
      "Chauhan","Rathore","Solanki","Vyas","Jadeja","Gohil","Thakor","Parmar","Vaghela","Doshi"
    ];

    const binds: any[] = [];
    const countResult = await conn.execute(`SELECT COUNT(*) FROM GENMST_CUSTOMER`);
    const currentCount = Number((countResult.rows as any[])[0][0]);
    console.log(`Current GENMST_CUSTOMER rows: ${currentCount}`);

    const BATCH_SIZE = 3000;
    for (let i = 1; i <= BATCH_SIZE; i++) {
      const idx = currentCount + i;
      const fn = firstNames[Math.floor(Math.random() * firstNames.length)];
      const ln = lastNames[Math.floor(Math.random() * lastNames.length)];
      const name = `${fn} ${ln}`;
      const email = `${fn.toLowerCase()}.${ln.toLowerCase()}${idx}@example.com`;
      const mobile = `9${String(100000000 + Math.floor(Math.random() * 900000000))}`;
      binds.push([name, email, mobile]);
    }

    console.log(`Executing batch insert of ${binds.length} records...`);
    const sql = `INSERT INTO GENMST_CUSTOMER (CUSTOMER_NAME, EMAIL_ID, MOBILE_NUMBER) VALUES (:1, :2, :3)`;
    await conn.executeMany(sql, binds, { autoCommit: true });

    const newCountResult = await conn.execute(`SELECT COUNT(*) FROM GENMST_CUSTOMER`);
    const newCount = Number((newCountResult.rows as any[])[0][0]);
    console.log(`Successfully inserted 3000 records! Total GENMST_CUSTOMER rows: ${newCount}`);
  } finally {
    await conn.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
