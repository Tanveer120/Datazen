import "dotenv/config";
import oracledb from "oracledb";

async function main() {
  const conn = await oracledb.getConnection({
    user: process.env.ORACLE_USER!,
    password: process.env.ORACLE_PASSWORD!,
    connectionString: `${process.env.ORACLE_HOST}:${process.env.ORACLE_PORT}/${process.env.ORACLE_SERVICE}`,
  });

  try {
    await conn.execute(`BEGIN EXECUTE IMMEDIATE 'DROP TABLE GEN_PROP_INFORMATION'; EXCEPTION WHEN OTHERS THEN NULL; END;`);
    await conn.execute(`BEGIN EXECUTE IMMEDIATE 'DROP TABLE GENMST_CUSTOMER'; EXCEPTION WHEN OTHERS THEN NULL; END;`);

    await conn.execute(`
      CREATE TABLE GENMST_CUSTOMER (
        CUSTOMER_ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        CUSTOMER_NAME VARCHAR2(150) NOT NULL,
        EMAIL_ID VARCHAR2(200),
        MOBILE_NUMBER VARCHAR2(20)
      )
    `);

    await conn.execute(`
      CREATE TABLE GEN_PROP_INFORMATION (
        POLICY_NO VARCHAR2(30) PRIMARY KEY,
        PROPOSAL_NO VARCHAR2(30) NOT NULL,
        CUSTOMER_ID NUMBER NOT NULL REFERENCES GENMST_CUSTOMER(CUSTOMER_ID),
        AMOUNT NUMBER(15,2) NOT NULL
      )
    `);

    const firstNames = ["Aarav","Vivaan","Aditya","Arjun","Sai","Rohan","Vihaan","Krishna","Ayaan","Reyansh",
      "Ananya","Diya","Ishita","Nisha","Priya","Kavya","Meera","Riya","Sneha","Tanya",
      "Rahul","Vikram","Sanjay","Manoj","Suresh","Rajesh","Amit","Deepak","Nitin","Karan",
      "Pooja","Shreya","Neha","Divya","Anjali","Swati","Geeta","Sunita","Rekha","Lata",
      "Vikas","Ravi","Gaurav","Tarun","Nikhil","Aakash","Ganesh","Mohan","Hitesh","Prakash",
      "Mangesh","Ramesh","Dinesh","Paresh","Haresh","Bhavesh","Yogesh","Rakesh","Jignesh","Keyur",
      "Parth","Nisarg","Himanshu","Sachin","Abhishek","Chetan","Darshan","Jatin","Kapil","Mukesh",
      "Ashwin","Bharat","Chirag","Dhaval","Gopal","Hardik","Jay","Kiran","Lalit","Mayur",
      "Om","Pranav","Rajan","Shankar","Tejas","Umesh","Varun","Waman","Yash","Zuben",
      "Ganesh","Ishaan","Jai","Keshav","Lakshya","Milind","Naman","Omkar","Pratik","Rudra"];
    const lastNames = ["Sharma","Patel","Kumar","Singh","Reddy","Nair","Iyer","Mishra","Joshi","Desai",
      "Gupta","Mehta","Shah","Bose","Chatterjee","Banerjee","Mukherjee","Das","Sen","Ghosh",
      "Verma","Tiwari","Pandey","Srivastava","Rao","Prasad","Menon","Pillai","Kapoor","Malhotra",
      "Chauhan","Rathore","Solanki","Vyas","Jadeja","Gohil","Thakor","Parmar","Vaghela","Doshi"];

    for (let i = 0; i < 100; i++) {
      const fn = firstNames[i % firstNames.length];
      const ln = lastNames[i % lastNames.length];
      const name = `${fn} ${ln}`;
      const email = `${fn.toLowerCase()}.${ln.toLowerCase()}${i}@example.com`;
      const mobile = `9${String(8000000000 + Math.floor(Math.random() * 2000000000)).slice(0, 9)}`;
      await conn.execute(
        `INSERT INTO GENMST_CUSTOMER (CUSTOMER_NAME, EMAIL_ID, MOBILE_NUMBER) VALUES (:1, :2, :3)`,
        [name, email, mobile],
        { autoCommit: false }
      );
    }
    await conn.commit();

    const idResult = await conn.execute(
      `SELECT CUSTOMER_ID FROM GENMST_CUSTOMER ORDER BY CUSTOMER_ID`
    );
    const customerIds = (idResult.rows ?? []).map((r: any) => Number(r[0]));
    console.log(`Inserted ${customerIds.length} customers, IDs: ${customerIds[0]}..${customerIds[customerIds.length - 1]}`);

    for (let i = 0; i < 100; i++) {
      const policyNo = `POL${String(20260001 + i)}`;
      const proposalNo = `PRP${String(100001 + i)}`;
      const custId = customerIds[i % customerIds.length];
      const amount = Math.round((5000 + Math.random() * 95000) * 100) / 100;
      await conn.execute(
        `INSERT INTO GEN_PROP_INFORMATION (POLICY_NO, PROPOSAL_NO, CUSTOMER_ID, AMOUNT) VALUES (:1, :2, :3, :4)`,
        [policyNo, proposalNo, custId, amount],
        { autoCommit: false }
      );
    }
    await conn.commit();

    console.log("Done! Created GENMST_CUSTOMER (100 rows) and GEN_PROP_INFORMATION (100 rows).");
  } finally {
    await conn.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
